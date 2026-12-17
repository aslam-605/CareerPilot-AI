SUMMARY_GENERATION = """\
Task: create a concise, factual professional summary for a resume. Use the
provided role, approved profile context, and saved resume only. Return JSON
with exactly: summary (string, 40-100 words), short_summary (string, at most
40 words), detailed_summary (string, at most 140 words), and
needs_more_information (array of questions). For a fresher, emphasize verified
education, projects, and skills; do not imply employment. If facts are sparse,
write only what is supported and ask for missing details.
"""

SUMMARY_IMPROVEMENT = """\
Task: improve the provided professional summary for clarity, grammar,
conciseness, and professional tone while preserving its exact factual meaning.
Return JSON with exactly suggested_text (string, at most 3000 characters),
rationale (string, at most 500 characters), and needs_more_information
(array of questions). Do not add a role, qualification, skill, result, or
metric not found in the supplied facts.
"""
