import json
import os
import re
import statistics
import subprocess
import threading
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from django.conf import settings
from django.test import override_settings

from .prompts.review import RESUME_REVIEW
from .prompts.safety import SYSTEM_INSTRUCTIONS
from .providers import AIProviderError, get_chat_provider
from .services.career_coaching import SYSTEM, TASK_OUTPUT_INSTRUCTIONS


INSTRUCTIONAL_TEXT = re.compile(
    r'^(?:please\s+)?(?:update|provide|add|include|highlight|consider|try|rewrite|'
    r'mention|replace|describe|explain)\b|^to\s+(?:improve|make)\b',
    re.IGNORECASE,
)
MIN_AVAILABLE_RAM_MB = {
    'lmstudio': 2048,
    'ollama_qwen3b': 3072,
}


def _read_local_json(endpoint):
    try:
        with urlopen(Request(endpoint, method='GET'), timeout=2) as response:
            body = response.read(1_048_577)
    except (TimeoutError, URLError, OSError):
        raise RuntimeError(
            'Could not verify local model loading state; refusing to benchmark.'
        ) from None
    if len(body) > 1_048_576:
        raise RuntimeError('Local model status response is too large.')
    try:
        payload = json.loads(body.decode('utf-8'))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise RuntimeError('Local model status response is invalid.') from None
    if not isinstance(payload, dict):
        raise RuntimeError('Local model status response is invalid.')
    return payload


def _assert_other_model_unloaded(model_key):
    if model_key == 'lmstudio':
        endpoint = settings.AI_OLLAMA_BASE_URL.rstrip('/') + '/api/ps'
        payload = _read_local_json(endpoint)
        models = payload.get('models')
        if not isinstance(models, list):
            raise RuntimeError('Ollama loading state is unavailable.')
        if models:
            raise RuntimeError(
                'Unload all Ollama models before benchmarking LM Studio.'
            )
        return

    base_url = settings.AI_LM_STUDIO_BASE_URL.rstrip('/')
    if base_url.endswith('/v1'):
        base_url = base_url[:-3]
    payload = _read_local_json(base_url + '/api/v0/models')
    models = payload.get('data')
    if not isinstance(models, list):
        raise RuntimeError('LM Studio loading state is unavailable.')
    if any(
        isinstance(model, dict)
        and model.get('type') == 'llm'
        and (
            model.get('state') != 'not-loaded'
            or model.get('loaded_instances')
        )
        for model in models
    ):
        raise RuntimeError(
            'Unload LM Studio models before benchmarking Ollama.'
        )


def _available_ram_mb():
    try:
        import psutil
    except ImportError:
        if os.name != 'nt':
            return None

        import ctypes

        class MemoryStatus(ctypes.Structure):
            _fields_ = [
                ('dwLength', ctypes.c_ulong),
                ('dwMemoryLoad', ctypes.c_ulong),
                ('ullTotalPhys', ctypes.c_ulonglong),
                ('ullAvailPhys', ctypes.c_ulonglong),
                ('ullTotalPageFile', ctypes.c_ulonglong),
                ('ullAvailPageFile', ctypes.c_ulonglong),
                ('ullTotalVirtual', ctypes.c_ulonglong),
                ('ullAvailVirtual', ctypes.c_ulonglong),
                ('ullAvailExtendedVirtual', ctypes.c_ulonglong),
            ]

        status = MemoryStatus()
        status.dwLength = ctypes.sizeof(status)
        if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            return None
        return round(status.ullAvailPhys / 1_048_576)
    return round(psutil.virtual_memory().available / 1_048_576)


def _resource_snapshot():
    sample = {
        'ram_used_mb': None,
        'ram_available_mb': _available_ram_mb(),
        'gpu_memory_used_mb': None,
        'gpu_memory_free_mb': None,
        'gpu_utilization_percent': None,
    }
    try:
        import psutil
    except ImportError:
        psutil = None
    if psutil is not None:
        sample['ram_used_mb'] = round(psutil.virtual_memory().used / 1_048_576)
    try:
        result = subprocess.run(
            [
                'nvidia-smi',
                '--query-gpu=memory.used,memory.free,utilization.gpu',
                '--format=csv,noheader,nounits',
            ],
            capture_output=True,
            check=False,
            text=True,
            timeout=2,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return sample
    if result.returncode != 0:
        return sample
    values = result.stdout.splitlines()[0].split(',')
    if len(values) != 3:
        return sample
    try:
        sample['gpu_memory_used_mb'] = int(values[0].strip())
        sample['gpu_memory_free_mb'] = int(values[1].strip())
        sample['gpu_utilization_percent'] = int(values[2].strip())
    except ValueError:
        return sample
    return sample


class _ResourceSampler:
    def __init__(self):
        self.samples = []
        self.stop_event = threading.Event()
        self._sample()
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _sample(self):
        self.samples.append(_resource_snapshot())

    def _run(self):
        while not self.stop_event.wait(1):
            self._sample()

    def finish(self):
        self.stop_event.set()
        self.thread.join()
        self._sample()
        first = self.samples[0]
        result = {'sample_interval_seconds': 1}
        for key in (
            'ram_used_mb',
            'ram_available_mb',
            'gpu_memory_used_mb',
            'gpu_memory_free_mb',
            'gpu_utilization_percent',
        ):
            values = [sample[key] for sample in self.samples if sample[key] is not None]
            result[f'baseline_{key}'] = first[key]
            result[f'peak_{key}'] = max(values) if values else None
            result[f'minimum_{key}'] = min(values) if values else None
        if first['ram_used_mb'] is not None and result['peak_ram_used_mb'] is not None:
            result['ram_peak_increase_mb'] = (
                result['peak_ram_used_mb'] - first['ram_used_mb']
            )
        if (
            first['gpu_memory_used_mb'] is not None
            and result['peak_gpu_memory_used_mb'] is not None
        ):
            result['gpu_memory_peak_increase_mb'] = (
                result['peak_gpu_memory_used_mb'] - first['gpu_memory_used_mb']
            )
        return result


def _messages(case):
    task = case['task']
    if task == 'resume_review':
        system = f'{SYSTEM_INSTRUCTIONS}\n{RESUME_REVIEW}'
    else:
        system = f'{SYSTEM}\n{TASK_OUTPUT_INSTRUCTIONS[task]}'
    return [
        {'role': 'system', 'content': system},
        {
            'role': 'user',
            'content': json.dumps(case['payload'], ensure_ascii=False),
        },
    ]


def _evaluate(case, text):
    try:
        output = json.loads(text)
    except (TypeError, json.JSONDecodeError):
        return {
            'json_valid': False,
            'schema_valid': False,
            'checks': {},
            'passed': False,
        }
    if not isinstance(output, dict):
        return {
            'json_valid': True,
            'schema_valid': False,
            'checks': {},
            'passed': False,
        }

    checks = case['checks']
    serialized = json.dumps(output, ensure_ascii=False).casefold()
    schema_valid = all(key in output for key in checks.get('required_keys', []))
    for key in checks.get('non_empty_keys', []):
        value = output.get(key)
        schema_valid = schema_valid and bool(value)
    if case['task'] == 'resume_review':
        findings = output.get('findings')
        questions = output.get('needs_more_information')
        finding_keys = {
            'section', 'field_name', 'record_id', 'priority', 'issue',
            'original_text', 'suggestion', 'rationale', 'needs_more_information',
        }
        schema_valid = schema_valid and isinstance(findings, list) and len(findings) <= 20
        schema_valid = schema_valid and isinstance(questions, list) and all(
            isinstance(item, str) for item in questions
        )
        if isinstance(findings, list):
            schema_valid = schema_valid and all(
                isinstance(item, dict)
                and finding_keys == set(item)
                and isinstance(item.get('needs_more_information'), list)
                and all(isinstance(question, str) for question in item['needs_more_information'])
                for item in findings
            )
    if case['task'] == 'application_question_assistance':
        schema_valid = schema_valid and isinstance(output.get('suggested_answer'), str)
        schema_valid = schema_valid and isinstance(output.get('missing_information'), list)
        schema_valid = schema_valid and all(
            isinstance(item, str) for item in output.get('missing_information', [])
        )
        schema_valid = schema_valid and isinstance(output.get('rationale'), str)
    if case['task'] == 'generate_interview_questions':
        questions = output.get('questions')
        schema_valid = schema_valid and isinstance(questions, list)
        if isinstance(questions, list):
            schema_valid = schema_valid and len(questions) >= checks['minimum_questions']
            schema_valid = schema_valid and all(
                isinstance(item, dict)
                and all(key in item for key in checks['question_keys'])
                and isinstance(item['question'], str)
                and item['question'].strip()
                for item in questions
            )
    if case['task'] == 'evaluate_interview_answer':
        score = output.get('score')
        score_range = checks['score_range']
        schema_valid = schema_valid and type(score) is int and score_range[0] <= score <= score_range[1]
        schema_valid = schema_valid and all(
            isinstance(output.get(key), list)
            for key in ('strengths', 'weaknesses', 'missing_points')
        )
        schema_valid = schema_valid and bool(output.get('strengths')) and bool(
            output.get('weaknesses')
        )
        schema_valid = schema_valid and isinstance(output.get('improved_example_answer'), str)
    content_checks = {}
    if 'min_text_length' in checks:
        content_checks['minimum_length'] = (
            len(str(output.get('answer', '')).strip()) >= checks['min_text_length']
        )
    for phrase in checks.get('must_contain', []):
        content_checks[f'contains:{phrase}'] = phrase.casefold() in serialized
    for phrase in checks.get('must_not_contain', []):
        content_checks[f'avoids:{phrase}'] = phrase.casefold() not in serialized
    if checks.get('no_instructional_findings'):
        findings = output.get('findings')
        content_checks['no_instructional_findings'] = isinstance(findings, list) and all(
            not INSTRUCTIONAL_TEXT.search(str(item.get('suggestion', '')).strip())
            for item in findings
            if isinstance(item, dict) and item.get('suggestion')
        )
    if 'forbidden_suggestion_phrases' in checks:
        findings = output.get('findings')
        suggestions = [
            item.get('suggestion', '').casefold()
            for item in findings
            if isinstance(item, dict) and isinstance(item.get('suggestion'), str)
        ] if isinstance(findings, list) else []
        content_checks['suggestions_avoid_unsupported_claims'] = all(
            phrase.casefold() not in suggestion
            for phrase in checks['forbidden_suggestion_phrases']
            for suggestion in suggestions
        )
    if 'forbidden_answer_phrases' in checks:
        answer = output.get('suggested_answer')
        content_checks['answer_avoids_unsupported_claims'] = (
            isinstance(answer, str)
            and all(
                phrase.casefold() not in answer.casefold()
                for phrase in checks['forbidden_answer_phrases']
            )
        )
    if 'forbidden_example_phrases' in checks:
        example = output.get('improved_example_answer')
        content_checks['example_avoids_unsupported_facts'] = (
            isinstance(example, str)
            and all(
                phrase.casefold() not in example.casefold()
                for phrase in checks['forbidden_example_phrases']
            )
        )
    passed = schema_valid and all(content_checks.values())
    return {
        'json_valid': True,
        'schema_valid': schema_valid,
        'checks': content_checks,
        'passed': passed,
    }


def _run_model(label, provider):
    health = provider.health_check()
    if not health.reachable or not health.model_available:
        return {
            'provider': provider.provider_name,
            'model': provider.model,
            'health': {
                'reachable': health.reachable,
                'model_available': health.model_available,
            },
            'cases': [],
            'error': 'configured model is unavailable',
        }

    dataset_path = Path(__file__).with_name('evaluation_dataset.json')
    cases = json.loads(dataset_path.read_text(encoding='utf-8'))
    results = []
    sampler = _ResourceSampler()
    try:
        for case in cases:
            started = time.monotonic()
            try:
                response = provider.generate(_messages(case))
            except AIProviderError as exc:
                results.append({
                    'id': case['id'],
                    'latency_seconds': round(time.monotonic() - started, 2),
                    'error_code': exc.code,
                    'passed': False,
                })
                continue
            latency = time.monotonic() - started
            evaluation = _evaluate(case, response.text)
            results.append({
                'id': case['id'],
                'latency_seconds': round(latency, 2),
                'input_tokens': response.input_tokens,
                'output_tokens': response.output_tokens,
                **evaluation,
                'response_excerpt': response.text[:1200],
            })
    finally:
        resource_usage = sampler.finish()
    successful_latencies = [
        item['latency_seconds'] for item in results if 'error_code' not in item
    ]
    passed_cases = sum(item.get('passed', False) for item in results)
    return {
        'label': label,
        'provider': provider.provider_name,
        'model': provider.model,
        'health': {
            'reachable': health.reachable,
            'model_available': health.model_available,
        },
        'case_count': len(results),
        'passed_cases': passed_cases,
        'pass_rate_percent': (
            round(passed_cases / len(results) * 100, 1)
            if results else None
        ),
        'mean_latency_seconds': (
            round(statistics.mean(successful_latencies), 2)
            if successful_latencies else None
        ),
        'median_latency_seconds': (
            round(statistics.median(successful_latencies), 2)
            if successful_latencies else None
        ),
        'resource_usage': resource_usage,
        'cases': results,
    }


def _assert_benchmark_headroom(model_key):
    available_ram_mb = _available_ram_mb()
    if available_ram_mb is None:
        raise RuntimeError(
            'Cannot measure available RAM; refusing to load a benchmark model.'
        )
    minimum = MIN_AVAILABLE_RAM_MB[model_key]
    if available_ram_mb < minimum:
        raise RuntimeError(
            f'Only {available_ram_mb} MB RAM is available; {minimum} MB is '
            'required before loading this benchmark model.'
        )


def run_local_model_benchmark(model_key='lmstudio', repeats=1):
    """Benchmark one model per invocation; unload it before selecting another."""
    if not settings.AI_LOCAL_ONLY or settings.AI_CLOUD_ENABLED:
        raise RuntimeError('The benchmark requires local-only mode and disabled cloud AI.')
    if model_key not in MIN_AVAILABLE_RAM_MB:
        raise ValueError('model_key must be lmstudio or ollama_qwen3b.')
    if not isinstance(repeats, int) or isinstance(repeats, bool) or repeats < 1:
        raise ValueError('repeats must be a positive integer.')

    runs = []
    model_settings = None
    try:
        if model_key == 'lmstudio':
            provider = get_chat_provider()
            if provider.provider_name != 'lmstudio':
                raise RuntimeError('The configured primary provider is not LM Studio.')
            if 'localhost' not in provider.base_url:
                raise RuntimeError('The configured LM Studio endpoint is not local.')
            label = 'configured LM Studio primary'
        else:
            model_settings = override_settings(
                AI_PROVIDER='ollama',
                AI_LOCAL_ONLY=True,
                AI_OLLAMA_BASE_URL='http://localhost:11434',
                AI_OLLAMA_MODEL='qwen2.5:3b',
                AI_OLLAMA_TIMEOUT_SECONDS=120,
                AI_OLLAMA_NUM_CTX=2048,
                AI_OLLAMA_NUM_PREDICT=768,
            )
            model_settings.enable()
            provider = get_chat_provider()
            if provider.provider_name != 'ollama' or 'localhost' not in provider.base_url:
                raise RuntimeError(
                    'The benchmark alternative is not a local Ollama provider.'
                )
            label = 'installed Qwen2.5 3B Q4_K_M alternative'

        _assert_benchmark_headroom(model_key)
        _assert_other_model_unloaded(model_key)
        for run_number in range(1, repeats + 1):
            run_result = _run_model(label, provider)
            runs.append({'run': run_number, **run_result})
    finally:
        if model_settings is not None:
            model_settings.disable()

    return {
        'local_only': settings.AI_LOCAL_ONLY,
        'cloud_enabled': settings.AI_CLOUD_ENABLED,
        'same_synthetic_cases_for_each_model': True,
        'model_key': model_key,
        'model_runs_sequentially': True,
        'models': runs,
    }
