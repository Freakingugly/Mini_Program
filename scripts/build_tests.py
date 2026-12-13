#!/usr/bin/env python3
"""Перетворює Word-файли з папки tests/ на data/tests.json."""
from pathlib import Path
import json, re, sys
from docx import Document

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"
OUTPUT = ROOT / "data" / "tests.json"
SUBJECTS = {"anatomy", "pharmacology", "biochemistry", "physiology", "pathology", "microbiology", "therapy", "surgery"}
LEVELS = {"1": "basic", "2": "medium", "3": "clinical", "4": "mix"}
LETTERS = {"A": 0, "А": 0, "B": 1, "Б": 1, "C": 2, "В": 2, "D": 3, "Г": 3}
OPTION = re.compile(r"^\s*([✓✔☑]\s*)?([A-DАБВГ])\s*[).]\s*(.*?)\s*([✓✔☑]\s*)?(?:\[ПРАВИЛЬНА ВІДПОВІДЬ\])?\s*$", re.I)
EXPLANATION = re.compile(r"^\s*Пояснення\s*[:：—-]\s*(.*)$", re.I)
NUMBERED = re.compile(r"^\s*(?:Питання\s*)?(\d+)[.)]\s*(.*)$", re.I)


def identify(path):
    subject = path.parent.name
    if subject not in SUBJECTS:
        raise ValueError(f"Файл має бути в папці предмета tests/<subject>/: {path}")
    match = re.match(r"^(\d+)[_-]", path.stem) or re.search(r"[_-](\d+)[_-]", path.stem)
    if not match or match.group(1) not in LEVELS:
        raise ValueError(f"Назва файлу має починатися з 1_, 2_, 3_ або 4_: {path.name}")
    return subject, LEVELS[match.group(1)]


def parse_docx(path):
    paragraphs = [p.text.strip().replace("\xa0", " ") for p in Document(path).paragraphs if p.text.strip()]
    questions, current, pending = [], None, False
    for line in paragraphs:
        header = re.match(r"^Питання\s+(\d+)\s*[.:)]\s*(.*)$", line, re.I)
        if header and (not header.group(2).strip() or header.group(2).strip().startswith("[")):
            if current: questions.append(current); current = None
            pending = True
            continue
        option = OPTION.match(line)
        if option:
            if current is None: raise ValueError(f"Варіант відповіді без питання: {path.name}: {line[:80]}")
            prefix, letter, text, suffix = option.groups()
            text = re.sub(r"\s*\[ПРАВИЛЬНА ВІДПОВІДЬ\]\s*$", "", text, flags=re.I).strip()
            current["options"].append(text)
            if prefix or suffix or "ПРАВИЛЬНА ВІДПОВІДЬ" in line.upper():
                if "correctIndex" in current: raise ValueError(f"Дві правильні відповіді: {path.name}")
                current["correctIndex"] = LETTERS[letter.upper()]
            continue
        explanation = EXPLANATION.match(line)
        if explanation:
            if current is None: raise ValueError(f"Пояснення без питання: {path.name}")
            current["explanation"] = explanation.group(1).strip()
            questions.append(current); current = None; pending = False
            continue
        numbered = NUMBERED.match(line)
        if numbered:
            if current: questions.append(current)
            question_text = numbered.group(2).strip()
            if not question_text:
                current = None; pending = True
            elif question_text.startswith("["):
                remainder = re.sub(r"^\[[^]]*\]\s*", "", question_text).strip()
                if remainder:
                    current = {"question": remainder, "options": []}; pending = False
                else:
                    current = None; pending = True
            else:
                current = {"question": question_text, "options": []}; pending = False
            continue
        if pending and current is None:
            current = {"question": line, "options": []}; pending = False
        elif current is not None and not current["options"]:
            current["question"] += " " + line
        elif current is not None and current["options"]:
            current["options"][-1] += " " + line
    if current: questions.append(current)

    normalized = []
    for number, question in enumerate(questions, 1):
        if len(question["options"]) != 4:
            raise ValueError(f"{path.name}: питання {number}: потрібно 4 варіанти, знайдено {len(question['options'])}")
        if "correctIndex" not in question:
            raise ValueError(f"{path.name}: питання {number}: не позначено правильну відповідь")
        normalized.append({
            "question": question["question"].strip(),
            "options": [option.strip() for option in question["options"]],
            "correctIndex": question["correctIndex"],
            "explanation": question.get("explanation", "").strip(),
        })
    if len(normalized) != 50:
        raise ValueError(f"{path.name}: очікується 50 питань, знайдено {len(normalized)}")
    return normalized


def balance_options(questions, subject, level):
    """Рівномірно розподіляє правильні відповіді між A/B/C/D без зміни змісту."""
    offset = sum(ord(char) for char in f"{subject}/{level}") % 4
    for index, question in enumerate(questions):
        correct = question["options"][question["correctIndex"]]
        distractors = [option for i, option in enumerate(question["options"]) if i != question["correctIndex"]]
        shift = (index + offset) % 3
        distractors = distractors[shift:] + distractors[:shift]
        position = (index + offset) % 4
        options = list(distractors)
        options.insert(position, correct)
        question["options"] = options
        question["correctIndex"] = position
    return questions


def main():
    bank = {subject: {level: [] for level in LEVELS.values()} for subject in sorted(SUBJECTS)}
    files = sorted(TESTS.rglob("*.docx"))
    if not files: raise SystemExit("У папці tests/ не знайдено Word-файлів .docx")
    for path in files:
        subject, level = identify(path)
        if bank[subject][level]: raise ValueError(f"Дубль набору тестів: {subject}/{level}")
        bank[subject][level] = balance_options(parse_docx(path), subject, level)
        print(f"OK: {path.relative_to(ROOT)} — {len(bank[subject][level])} питань")
    missing = [(s, l) for s in sorted(SUBJECTS) for l in LEVELS.values() if len(bank[s][l]) != 50]
    if missing:
        raise SystemExit("Не всі набори мають по 50 питань: " + ", ".join(f"{s}/{l}" for s,l in missing))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(bank, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Готово: {OUTPUT.relative_to(ROOT)} — {sum(len(q) for v in bank.values() for q in v.values())} питань")

if __name__ == "__main__":
    try: main()
    except Exception as error:
        print(f"ПОМИЛКА: {error}", file=sys.stderr)
        raise
