"""
Hybrid retriever for Anteroom, same pattern used in RAG-Forge:

  1. Dense retrieval from Pinecone (semantic similarity)
  2. Sparse retrieval via local BM25 (lexical/keyword match)
  3. Reciprocal Rank Fusion (RRF) to combine both ranked lists
  4. Cross-encoder reranking of the fused candidates for the final order

Why bother with sparse + fusion + reranking here specifically: interview
prep chunks lean on exact terminology ("CAP theorem", "cross-encoder",
"window function") that dense embeddings can under-weight in favor of
looser semantic similarity. BM25 catches the exact-term matches, RRF
combines both rankings without hand-tuned weights, and the cross-encoder
does a more expensive but more accurate final pass over just the fused
candidate pool (cheap because it only scores ~10 pairs, not the whole
corpus).
"""

import logging

import torch
from rank_bm25 import BM25Okapi
from pinecone import Pinecone, ServerlessSpec
from sentence_transformers import SentenceTransformer, CrossEncoder

# This deployment serves ~5-10 concurrent users on a small (often 512MB)
# container -- inference latency isn't the bottleneck, memory is. Each
# extra torch worker thread carries its own stack + scratch buffers;
# pinning to 1 keeps the embedder/reranker's resident footprint down.
# (Redundant with OMP_NUM_THREADS in render.yaml, but that env var only
# helps if it's set before torch loads -- this always applies.)
torch.set_num_threads(1)

from app.config import (
    PINECONE_API_KEY,
    PINECONE_INDEX_NAME,
    PINECONE_ENVIRONMENT,
    EMBEDDING_MODEL,
    RERANKER_MODEL,
)
from app.rag.corpus_store import add_to_corpus, load_corpus

_pc = Pinecone(api_key=PINECONE_API_KEY)

_embedder = None
_reranker = None
_index = None


def get_embedder():
    """Lazy-loaded so importing this module never requires network access."""
    global _embedder
    if _embedder is None:
        _embedder = SentenceTransformer(EMBEDDING_MODEL)
    return _embedder


def get_reranker():
    global _reranker
    if _reranker is None:
        _reranker = CrossEncoder(RERANKER_MODEL)
    return _reranker


def ensure_index_exists():
    embed_dim = get_embedder().get_sentence_embedding_dimension()
    existing = [idx["name"] for idx in _pc.list_indexes()]
    if PINECONE_INDEX_NAME not in existing:
        _pc.create_index(
            name=PINECONE_INDEX_NAME,
            dimension=embed_dim,
            metric="cosine",
            spec=ServerlessSpec(cloud="aws", region=PINECONE_ENVIRONMENT),
        )
    return _pc.Index(PINECONE_INDEX_NAME)


def get_index():
    global _index
    if _index is None:
        _index = ensure_index_exists()
    return _index


def upsert_material(chunks: list[dict]):
    """
    chunks: list of {"id": str, "text": str, "topic": str}
    Embeds and upserts into Pinecone (dense) and mirrors into the local
    corpus store (for BM25 sparse search).
    """
    index = get_index()
    embedder = get_embedder()
    vectors = []
    for chunk in chunks:
        embedding = embedder.encode(chunk["text"]).tolist()
        vectors.append(
            {
                "id": chunk["id"],
                "values": embedding,
                "metadata": {"text": chunk["text"], "topic": chunk["topic"]},
            }
        )
    index.upsert(vectors=vectors)
    add_to_corpus(chunks)


def _dense_search(query: str, top_k: int) -> list[tuple[str, str]]:
    """Returns ranked [(id, text), ...] from Pinecone dense search over the
    whole corpus -- no topic filter, see retrieve_context's docstring for why."""
    index = get_index()
    query_embedding = get_embedder().encode(query).tolist()

    results = index.query(
        vector=query_embedding,
        top_k=top_k,
        include_metadata=True,
    )
    return [(m["id"], m["metadata"]["text"]) for m in results.get("matches", [])]


def _sparse_search(query: str, top_k: int) -> list[tuple[str, str]]:
    """Returns ranked [(id, text), ...] from local BM25 over the whole corpus."""
    corpus = load_corpus()
    if not corpus:
        return []

    tokenized_corpus = [c["text"].lower().split() for c in corpus]
    bm25 = BM25Okapi(tokenized_corpus)
    scores = bm25.get_scores(query.lower().split())

    ranked = sorted(zip(corpus, scores), key=lambda pair: pair[1], reverse=True)
    return [(c["id"], c["text"]) for c, score in ranked[:top_k] if score > 0]


def _reciprocal_rank_fusion(
    ranked_lists: list[list[tuple[str, str]]], k: int = 60
) -> list[tuple[str, str]]:
    """
    Combines multiple ranked (id, text) lists into one fused ranking using
    RRF: score(doc) = sum(1 / (k + rank)) across all lists it appears in.
    A doc that ranks well in *either* list (or both) rises to the top,
    without needing to hand-tune how much to trust dense vs. sparse.
    """
    scores: dict[str, float] = {}
    texts: dict[str, str] = {}

    for ranked in ranked_lists:
        for rank, (doc_id, text) in enumerate(ranked):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank + 1)
            texts[doc_id] = text

    fused = sorted(scores.items(), key=lambda pair: pair[1], reverse=True)
    return [(doc_id, texts[doc_id]) for doc_id, _ in fused]


# ms-marco-MiniLM-L-6-v2 cross-encoder raw score, below which a candidate
# chunk is dropped instead of being presented as grounding. Calibrated
# empirically against this exact corpus (see app/graph/nodes.py's calibration
# notes on retrieve_context_node for the query-shape half of this fix):
#   - Genuinely on-topic queries against their real matching chunk (e.g.
#     "SQL join bug" vs. the INNER/LEFT JOIN chunk) scored +3.6 to +9.2.
#   - Real, covered requirement tags queried end-to-end through this
#     pipeline scored from -8.9 (an abstract multi-clause competency
#     sentence, the weakest real case measured) up to -0.4 (a tag whose
#     wording directly overlaps a chunk).
#   - Roles with zero true coverage in this corpus (Chef, Civil Engineer)
#     scored -9.3 to -10.9 across multiple queries -- never better than -9.3.
# -9.0 sits just above that unrelated-role ceiling and just below the
# weakest observed real match, so it rejects every unrelated-role case
# measured while keeping every covered one. The margin for a weakly-worded
# but genuinely relevant tag is thin (well under 1 point) -- this is a
# property of the corpus being tiny and narrow (25 chunks, 5 subject
# areas), not something a smarter threshold alone fixes; growing the corpus
# is what would widen it.
RELEVANCE_THRESHOLD = -9.0

log = logging.getLogger("anteroom.trace")


def retrieve_context(
    query: str, top_k: int = 3, fusion_pool: int = 10
) -> str:
    """
    Full hybrid pipeline: dense + sparse -> RRF fusion -> cross-encoder
    rerank -> top_k, with a minimum relevance score (RELEVANCE_THRESHOLD)
    applied after reranking. Chunks that don't clear it are dropped rather
    than returned regardless of rank; if nothing clears it, returns "" --
    a query with no real match in the corpus should not silently hand the
    caller misleading "grounding" just to fill top_k slots.

    Deliberately no topic/category filter -- the corpus is small enough
    (a few dozen chunks) that dense + sparse search can run over all of it
    per call, and RRF + the cross-encoder rerank are exactly the mechanism
    that already exists to surface the relevant chunks for a given query.
    This also means it works identically for a free-typed custom role,
    which could never match a fixed topic string anyway.
    """
    dense = _dense_search(query, top_k=fusion_pool)
    sparse = _sparse_search(query, top_k=fusion_pool)

    if not dense and not sparse:
        return ""

    fused = _reciprocal_rank_fusion([dense, sparse])[:fusion_pool]
    if not fused:
        return ""

    reranker = get_reranker()
    pairs = [[query, text] for _, text in fused]
    rerank_scores = reranker.predict(pairs)

    reranked = sorted(zip(fused, rerank_scores), key=lambda pair: pair[1], reverse=True)
    log.info(
        "TRACE 2b scores | cutoff=%s | %s",
        RELEVANCE_THRESHOLD,
        [(doc_id, round(float(score), 2)) for (doc_id, _), score in reranked[:5]],
    )
    qualifying = [text for (_id, text), score in reranked if score >= RELEVANCE_THRESHOLD]
    if not qualifying:
        return ""

    return "\n---\n".join(qualifying[:top_k])
