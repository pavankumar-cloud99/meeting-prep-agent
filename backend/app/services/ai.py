from functools import lru_cache
from groq import Groq

from ..config import get_settings


@lru_cache
def client() -> Groq:
    key = get_settings().groq_api_key
    if not key:
        raise RuntimeError("GROQ_API_KEY is not configured. Add it to backend/.env.")
    return Groq(api_key=key)


def generate(system: str, prompt: str) -> str:
    response = client().chat.completions.create(
        model=get_settings().groq_model,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}],
        temperature=0.3,
        max_tokens=1200,
    )
    content = response.choices[0].message.content
    if not content:
        raise RuntimeError("Groq returned an empty response.")
    return content.strip()
