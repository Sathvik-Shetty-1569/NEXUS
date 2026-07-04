from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver

from app.graph.state import NexusState
from app.graph.nodes import (
    retrieve_context_node,
    generate_question_node,
    await_answer_node,
    judge_answer_node,
    route_after_judge,
    generate_report_node,
)


def build_nexus_graph():
    graph = StateGraph(NexusState)

    graph.add_node("retrieve_context", retrieve_context_node)
    graph.add_node("generate_question", generate_question_node)
    graph.add_node("await_answer", await_answer_node)
    graph.add_node("judge_answer", judge_answer_node)
    graph.add_node("generate_report", generate_report_node)

    graph.add_edge(START, "retrieve_context")
    graph.add_edge("retrieve_context", "generate_question")
    graph.add_edge("generate_question", "await_answer")
    graph.add_edge("await_answer", "judge_answer")

    graph.add_conditional_edges(
        "judge_answer",
        route_after_judge,
        {
            "retrieve_context": "retrieve_context",
            "generate_report": "generate_report",
        },
    )

    graph.add_edge("generate_report", END)

    # In-memory checkpointing keyed by thread_id -- swap for a persistent
    # checkpointer (e.g. SqliteSaver / PostgresSaver) before production use.
    checkpointer = MemorySaver()

    return graph.compile(checkpointer=checkpointer)


nexus_graph = build_nexus_graph()
