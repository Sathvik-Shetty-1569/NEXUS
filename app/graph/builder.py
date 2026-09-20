from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row

from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.postgres import PostgresSaver

from app.config import DATABASE_URL
from app.graph.state import AnteroomState
from app.graph.nodes import (
    extract_requirements_node,
    retrieve_context_node,
    generate_question_node,
    await_answer_node,
    judge_answer_node,
    evaluate_completeness_node,
    route_after_evaluate,
    generate_report_node,
    generate_verdict_node,
)


def build_anteroom_graph():
    graph = StateGraph(AnteroomState)

    graph.add_node("extract_requirements", extract_requirements_node)
    graph.add_node("retrieve_context", retrieve_context_node)
    graph.add_node("generate_question", generate_question_node)
    graph.add_node("await_answer", await_answer_node)
    graph.add_node("judge_answer", judge_answer_node)
    graph.add_node("evaluate_completeness", evaluate_completeness_node)
    graph.add_node("generate_report", generate_report_node)
    graph.add_node("generate_verdict", generate_verdict_node)

    graph.add_edge(START, "extract_requirements")
    graph.add_edge("extract_requirements", "retrieve_context")
    graph.add_edge("retrieve_context", "generate_question")
    graph.add_edge("generate_question", "await_answer")
    graph.add_edge("await_answer", "judge_answer")
    graph.add_edge("judge_answer", "evaluate_completeness")

    graph.add_conditional_edges(
        "evaluate_completeness",
        route_after_evaluate,
        {
            "retrieve_context": "retrieve_context",
            "generate_report": "generate_report",
        },
    )

    graph.add_edge("generate_report", "generate_verdict")
    graph.add_edge("generate_verdict", END)

    # Connection pool, not a single connection: managed Postgres providers
    # (Render, Railway, Supabase) close idle connections after a while --
    # a pool reconnects automatically instead of requiring an app restart.
    # min_size=1 keeps this cheap for a 5-10 user deployment.
    pool = ConnectionPool(
        conninfo=DATABASE_URL,
        min_size=1,
        max_size=5,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
    )
    checkpointer = PostgresSaver(pool)
    checkpointer.setup()  # idempotent -- creates checkpoint tables if missing

    return graph.compile(checkpointer=checkpointer)


anteroom_graph = build_anteroom_graph()
