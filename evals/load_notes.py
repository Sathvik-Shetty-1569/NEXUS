"""Adds the 161 notes to the real app (Pinecone index + Postgres corpus).

Run ONLY after search_eval.py, and only when your .env points at the index and
database you want to change. It overwrites notes with the same id.
    python evals/load_notes.py
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from app.rag.retriever import upsert_material

notes = json.loads((HERE / "notes.json").read_text(encoding="utf-8"))
upsert_material([{"id": n["id"], "text": n["text"], "topic": n["topic"]} for n in notes])
print(f"Loaded {len(notes)} notes.")
