import re


TECHNICAL_TERMS = (
    'python', 'django', 'flask', 'fastapi', 'javascript', 'typescript', 'react',
    'node', 'node.js', 'java', 'spring', 'c++', 'c#', 'go', 'rust', 'sql',
    'mysql', 'postgresql', 'mongodb', 'redis', 'docker', 'kubernetes', 'aws',
    'azure', 'gcp', 'git', 'github', 'linux', 'tensorflow', 'pytorch', 'scikit',
    'pandas', 'numpy', 'rest', 'api', 'graphql', 'html', 'css', 'sass',
)

UNSUPPORTED_FACT_TERMS = (
    'responsive design', 'authentication', 'routing', 'microservices',
    'deployed to production', 'production deployment', 'scalable', 'scalability',
    'exploratory data analysis', 'feature engineering', 'feature selection',
    'hyperparameter tuning', 'train_test_split', 'scikit-learn',
)

NUMBER_PATTERN = re.compile(
    r'(?<![A-Za-z0-9])\d+(?:,\d{3})*(?:\.\d+)?%?(?![A-Za-z0-9])'
)
GROUNDABLE_TECHNICAL_TERMS = tuple(
    term for term in TECHNICAL_TERMS if term not in {'go', 'rest'}
)


def _contains_phrase(text, phrase):
    plural_suffix = 's?' if not phrase.endswith('s') else ''
    return re.search(
        rf'(?<![a-z0-9]){re.escape(phrase.casefold())}{plural_suffix}(?![a-z0-9])',
        text.casefold(),
    ) is not None


def find_unsupported_claims(text, approved_evidence):
    candidate = str(text or '')
    evidence = str(approved_evidence or '')
    unsupported = {
        term for term in (*GROUNDABLE_TECHNICAL_TERMS, *UNSUPPORTED_FACT_TERMS)
        if _contains_phrase(candidate, term)
        and not _contains_phrase(evidence, term)
    }
    evidence_numbers = set(NUMBER_PATTERN.findall(evidence))
    unsupported.update(
        number
        for number in NUMBER_PATTERN.findall(candidate)
        if number not in evidence_numbers
    )
    return sorted(unsupported)
