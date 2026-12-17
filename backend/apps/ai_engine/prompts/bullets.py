BULLET_REWRITE = """\
Task: rewrite the requested experience or project text as concise, strong
resume bullet alternatives. Use active wording where supported. Do not invent
metrics, impact, responsibilities, or tools. If a number would help, ask the
user for a real measurement rather than inserting one. Return JSON with
exactly alternatives (array of 1-3 strings, each at most 500 characters) and
needs_more_information (array of questions).
"""

GRAMMAR_IMPROVEMENT = """\
Task: correct grammar, spelling, clarity, and professional tone in the supplied
text while preserving meaning and every factual detail. Return JSON with
exactly suggested_text (string, at most 5000 characters), rationale (string,
at most 500 characters), and needs_more_information (array of questions).
"""
