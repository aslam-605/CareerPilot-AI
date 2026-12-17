SKILL_SUGGESTIONS = """\
Task: suggest technical skills the user may want to add only when the supplied
resume evidence supports that they have actually used them. Keep existing
skills separate and unchanged. Never claim a suggested skill is verified.
Return JSON with exactly existing_skills (array of strings) and suggestions
(array of at most 10 objects containing exactly skill_name, category, reason,
and supporting_context; each a string). If evidence does not support a skill,
do not suggest it.
"""
