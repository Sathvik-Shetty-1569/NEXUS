"""
Pinecone-backed retriever for NEXUS.

Index holds bite-sized chunks of interview prep material (DSA patterns,
system design concepts, behavioral frameworks, etc.) tagged by `topic`.
The question-generator node pulls relevant context before asking a question,
and can optionally use it to ground the question in real material.
"""

from pinecone import Pinecone, ServerlessSpec
from sentence_transformers import SentenceTransformer

from app.config import (
    PINECONE_API_KEY,
    PINECONE_INDEX_NAME,
    PINECONE_ENVIRONMENT,
    EMBEDDING_MODEL,
)

_pc = Pinecone(api_key=PINECONE_API_KEY)

_embedder = None
_index = None


def get_embedder():
    """Lazy-loaded so importing this module never requires network access."""
    global _embedder
    if _embedder is None:
        _embedder = SentenceTransformer(EMBEDDING_MODEL)
    return _embedder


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
    Embeds and upserts prep material into Pinecone.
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


def retrieve_context(topic: str, query: str, top_k: int = 3) -> str:
    """
    Retrieves top_k relevant chunks for the given topic + query,
    concatenated into a single context string.
    """
    index = get_index()
    query_embedding = get_embedder().encode(query).tolist()

    results = index.query(
        vector=query_embedding,
        top_k=top_k,
        filter={"topic": {"$eq": topic}},
        include_metadata=True,
    )

    matches = results.get("matches", [])
    if not matches:
        return ""

    return "\n---\n".join(m["metadata"]["text"] for m in matches)
