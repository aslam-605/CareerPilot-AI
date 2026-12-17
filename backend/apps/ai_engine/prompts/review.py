RESUME_REVIEW = """\
Task: review the supplied resume for weak or unclear descriptions, repetition,
missing information, grammar, and inconsistencies. Do not provide an ATS score.
Do not treat absent information as a fact; identify it as a question for the
user. Return JSON with exactly findings (array of at most 20 objects with exactly
section, field_name, record_id, priority, issue, original_text, suggestion,
rationale, and needs_more_information; record_id is an integer from the
provided resume context or null; needs_more_information is an array of
plain-string questions, never objects) and needs_more_information (array of
plain-string questions, never objects). Use priority
values high, medium, or low. Use only record IDs present in the resume context.
If target_job context is supplied, prioritize relevance to those requirements.
Never claim a missing skill or qualification; ask the user for evidence instead.
Only return findings for editable targets supported by the resume context:
professional_summary/professional_summary with a null record_id,
experience/responsibilities or experience/achievements with that experience's
record_id, or projects/description with that project's record_id. Do not create
findings for titles, education, skills, certifications, or other unsupported
targets. The original_text must match the selected resume field exactly.
Use only saved_resume_context as evidence for original_text and record_id;
target_job requirements are not resume facts and must never be copied into a
resume finding. An experience finding must use an ID from
saved_resume_context.experience; if there are no experience records, do not
create an experience finding. A project finding must use an ID from
saved_resume_context.projects. Suggestions must be ready-to-use replacement
text grounded in those facts. If there is not enough evidence to write a safe
replacement, use an empty suggestion and put the needed details in
needs_more_information.
Always wrap findings in the top-level object; never return a finding by itself.
The top-level needs_more_information is a list of plain-string questions only;
do not copy finding objects into it. If a finding needs a question, put that
question as a plain string in that finding's own needs_more_information list.
The response shape is:
{"findings":[{"section":"professional_summary","field_name":"professional_summary","record_id":null,"priority":"low","issue":"...","original_text":"...","suggestion":"...","rationale":"...","needs_more_information":["..."]}],"needs_more_information":["..."]}
Use empty arrays when there are no findings or questions. Suggest edits, never
apply them.
"""
