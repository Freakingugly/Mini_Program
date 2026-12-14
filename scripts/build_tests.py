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
        question_text = question["question"].strip()
        options = [option.strip() for option in question["options"]]
        explanation_text = question.get("explanation", "").strip()
        if not question_text:
            raise ValueError(f"{path.name}: питання {number}: порожнє формулювання")
        if len(options) != 4:
            raise ValueError(f"{path.name}: питання {number}: потрібно 4 варіанти, знайдено {len(options)}")
        if any(not option for option in options):
            raise ValueError(f"{path.name}: питання {number}: один або кілька варіантів порожні")
        if "correctIndex" not in question:
            raise ValueError(f"{path.name}: питання {number}: не позначено правильну відповідь")
        if not explanation_text:
            raise ValueError(f"{path.name}: питання {number}: відсутнє пояснення (додайте абзац «Пояснення: ...»)")
        normalized.append({
            "question": question_text,
            "options": options,
            "correctIndex": question["correctIndex"],
            "explanation": explanation_text,
        })
    if len(normalized) != 50:
        raise ValueError(f"{path.name}: очікується 50 питань, знайдено {len(normalized)}")
    return normalized


def apply_clinical_corrections(questions, subject, level):
    """Застосовує перевірені редакційні виправлення після імпорту з Word."""
    overrides = [
        ("anatomy", "basic", "Який нормальний рівень глюкози в капілярній крові натще", {
            "question": "Який рівень глюкози венозної плазми натще відповідає діагностичному критерію цукрового діабету в дорослого?",
            "options": ["≥7,0 ммоль/л після щонайменше 8 годин без калорій", "≥5,6 ммоль/л після щонайменше 8 годин без калорій", "≥6,1 ммоль/л після щонайменше 8 годин без калорій", "≥6,5 ммоль/л після щонайменше 8 годин без калорій"],
            "correctIndex": 0,
            "explanation": "Діагностичний критерій діабету за глюкозою плазми натще — ≥7,0 ммоль/л після щонайменше 8 годин голодування. За відсутності однозначної симптомної гіперглікемії результат зазвичай підтверджують повторним тестом."
        }),
        ("surgery", "basic", "Який нормальний рівень глюкози в капілярній крові натще", {
            "question": "Який рівень глюкози венозної плазми натще відповідає діагностичному критерію цукрового діабету в дорослого?",
            "options": ["≥7,0 ммоль/л після щонайменше 8 годин без калорій", "≥5,6 ммоль/л після щонайменше 8 годин без калорій", "≥6,1 ммоль/л після щонайменше 8 годин без калорій", "≥6,5 ммоль/л після щонайменше 8 годин без калорій"],
            "correctIndex": 0,
            "explanation": "Діагностичний критерій діабету за глюкозою плазми натще — ≥7,0 ммоль/л після щонайменше 8 годин голодування. За відсутності однозначної симптомної гіперглікемії результат зазвичай підтверджують повторним тестом."
        }),
        ("anatomy", "basic", "Який нормальний діапазон систолічного артеріального тиску", {
            "question": "За класифікацією ESC 2024 який рівень офісного артеріального тиску належить до категорії «не підвищений»?",
            "options": ["Менше 120/70 мм рт. ст. за систолічним і діастолічним показниками", "120–139/70–89 мм рт. ст. за систолічним і діастолічним показниками", "140–159/90–99 мм рт. ст. за систолічним і діастолічним показниками", "160/100 мм рт. ст. або вище за одним із показників"],
            "correctIndex": 0,
            "explanation": "За ESC 2024 офісний АТ вважають не підвищеним, якщо систолічний показник нижчий за 120 мм рт. ст. і діастолічний нижчий за 70 мм рт. ст. Категорія підвищеного АТ починається від 120/70 мм рт. ст.; гіпертензія — від 140/90 мм рт. ст."
        }),
        ("biochemistry", "clinical", "Який препарат-відновник застосовують для лікування метгемоглобінемії", {
            "options": ["Внутрішньовенне введення метиленового синього за відсутності протипоказань", "Внутрішньовенне введення налоксону для усунення опіоїдного ефекту", "Внутрішньовенне введення атропіну для блокади мускаринових рецепторів", "Внутрішньовенне введення гепарину для пригнічення згортання крові"],
            "correctIndex": 0,
            "explanation": "При життєзагрозливій набутій метгемоглобінемії препаратом першої лінії є метиленовий синій. Його застосування потребує оцінки протипоказань, зокрема дефіциту Г6ФД; аскорбінову кислоту розглядають, коли метиленовий синій протипоказаний або недоступний, оскільки її дія повільніша."
        }),
        ("therapy", "clinical", "Яка базисна терапія показана пацієнтці", {
            "question": "Для дорослої пацієнтки з підтвердженою бронхіальною астмою та симптомами кілька разів на тиждень яку переважну схему полегшення симптомів рекомендує GINA Track 1?",
            "options": ["Низькодозовий ІКС-формотерол за потреби для полегшення симптомів", "Сальбутамол окремо за потреби без протизапальної терапії", "Щоденний LABA окремо без інгаляційного кортикостероїду", "Щоденний пероральний преднізолон для тривалого контролю симптомів"],
            "correctIndex": 0,
            "explanation": "Для дорослих і підлітків GINA віддає перевагу Track 1: низькодозовий ІКС-формотерол використовується за потреби як протизапальний засіб для полегшення симптомів на початкових кроках лікування. Режим підбирають з урахуванням віку, тяжкості, ризиків та доступного інгалятора."
        }),
    ]
    for target_subject, target_level, needle, replacement in overrides:
        if (subject, level) != (target_subject, target_level):
            continue
        matches = [question for question in questions if needle in question["question"]]
        if len(matches) != 1:
            raise ValueError(f"Не вдалося однозначно застосувати медичне виправлення: {subject}/{level}: {needle}")
        matches[0].update(replacement)

    answer_text_overrides = [
        ("anatomy", "basic", "Який м'яз є головним дихальним м'язом", "Діафрагма"),
        ("biochemistry", "basic", "Яка амінокислота є єдиною протеїногенною", "Гліцин"),
        ("microbiology", "clinical", "У дитини 6 років з'явилися болісна припухлість привушних", "Параміксовірус; небезпечний розвитком орхіту та можливим порушенням фертильності"),
        ("microbiology", "mix", "У дитини 11 місяців, яка не отримала планових щеплень", "Вірус поліомієліту"),
        ("pathology", "basic", "Як називається патологічне зменшення розмірів клітин", "Атрофія"),
        ("pathology", "basic", "Як називається зворотне заміщення одного диференційованого", "Метаплазія"),
        ("pathology", "basic", "Як називається процес програмованої (генетично детермінованої) загибелі", "Апоптоз"),
        ("pathology", "basic", "Як називається прижиттєве згортання крові", "Тромбоз"),
        ("pathology", "basic", "Як називається перенесення током крові або лімфи", "Емболія"),
        ("pathology", "basic", "Як називається судинний некроз тканин", "Інфаркт"),
        ("pathology", "basic", "Як називається скупчення гнійного ексудату", "Емпієма"),
        ("pathology", "basic", "Як називається загальне недокрів'я", "Анемія"),
        ("pathology", "basic", "Як називається скупчення транссудату", "Асцит"),
        ("pathology", "basic", "Як називається патологічне збільшення об'єму клітин", "Гіпертрофія"),
        ("pathology", "basic", "Як називається зупинка течії крові в судинах", "Стаз"),
        ("pathology", "basic", "Як називається змертвіння ділянки тканини", "Гангрена"),
        ("pathology", "basic", "Як називається позаклітинне відкладення аномального фібрилярного", "Амілоїдоз"),
        ("pharmacology", "mix", "Який механізм противиразкової дії вісмуту субцитрату", "Утворює захисну плівку на поверхні виразки, стимулює синтез простагландину Е2 і слизу та пригнічує ріст бактерій"),
        ("surgery", "mix", "У пацієнта 61 року через 4 тижні після тяжкого гострого панкреатиту", "Поетапне мініінвазивне лікування: дренування з некректомією за потреби"),
    ]
    for target_subject, target_level, needle, answer in answer_text_overrides:
        if (subject, level) != (target_subject, target_level):
            continue
        matches = [question for question in questions if needle in question["question"]]
        if len(matches) != 1:
            raise ValueError(f"Не вдалося однозначно прибрати мовну підказку: {subject}/{level}: {needle}")
        question = matches[0]
        question["options"][question["correctIndex"]] = answer

    length_review_overrides = [
        ("До якої групи лікарських засобів належить Еналаприл?", "Інгібітори АПФ"),
        ("Який механізм дії інгібіторів АПФ (наприклад, еналаприлу) забезпечує зниження артеріального тиску?", "Блокують утворення ангіотензину II та сповільнюють розпад брадикініну"),
        ("Чому при закупорці загальної жовчної протоки (ductus choledochus) виникає стеаторея (жирний кал)?", "Через нестачу жовчних кислот для емульгування жирів і всмоктування ліпідів"),
        ("Який фізіологічний механізм лежить в основі зіничного рефлексу на світло?", "Скорочення сфінктера зіниці парасимпатичними волокнами III пари черепних нервів"),
        ("Чому передозування неселективних НПЗЗ (наприклад, диклофенаку) часто викликає виразкове ураження слизової оболонки шлунка?", "Пригнічення ЦОГ-1 зменшує захисні простагландини слизової шлунка"),
        ("Який механізм розвитку гіпоглікемічної коми при передозуванні інсуліну?", "Посилене поглинання глюкози тканинами та пригнічення її утворення в печінці"),
        ("Як сальбутамол усуває напад бронхоспазму при бронхіальній астмі?", "Стимулює β2-рецептори бронхів і підвищує рівень цАМФ"),
        ("Чому при ураженні лівого поворотного гортанного нерва (n. laryngeus recurrens sinister) виникає осиплість голосу?", "Через парез внутрішніх м'язів гортані та неповне змикання голосових складок"),
        ("Яка ланка рефлекторної дуги колінного рефлексу замикається на рівні поперекових сегментів спинного мозку (L2–L4)?", "Моносинаптичний рефлекс розтягнення чотириголового м'яза стегна"),
        ("Яким чином серцеві глікозиди (дигоксин) посилюють силу серцевих скорочень (позитивний інотропний ефект)?", "Блокують Na⁺/K⁺-АТФазу, підвищуючи внутрішньоклітинний Ca²⁺"),
        ("Що відбувається при однобічному перерізанні правої половини спинного мозку на грудному рівні (синдром Броун-Секара)?", "Праворуч — парез і втрата глибокої чутливості; ліворуч — втрата болю й температури"),
        ("Чому прийом нітрогліцерину швидко купірує напад стенокардії?", "Вивільняє NO, розширює вени й коронарні судини та зменшує переднавантаження"),
        ("Який механізм дії фуросеміду забезпечує його потужний сечогінний ефект?", "Блокує котранспортер Na⁺/K⁺/2Cl⁻ у висхідному коліні петлі Генле"),
        ("Чому при тривалому застосуванні глюкокортикоїдів (наприклад, преднізолону) їх не можна відміняти раптово?", "Через пригнічення осі гіпоталамус–гіпофіз–наднирники та ризик наднирникової недостатності"),
        ("Як розвивається гемолітична жовтяниця при масивному руйнуванні еритроцитів?", "Накопичується непрямий білірубін, який печінка не встигає кон'югувати"),
        ("Який механізм дії прямого антикоагулянта гепарину?", "Посилює дію антитромбіну III, що пригнічує тромбін і фактор Xa"),
        ("Чому при подразненні рецепторів дуги аорти та каротидного синуса високим артеріальним тиском виникає брадикардія (рефлекс Циона–Людвіга та Герінга)?", "Посилюється вагусний вплив і гальмується судиноруховий центр"),
        ("Який патогенетичний механізм лежить в основі розвитку анафілактичного шоку?", "Реакція I типу: IgE запускає дегрануляцію тучних клітин і викид медіаторів"),
        ("Чому при тиреотоксикозі (гіперфункції щитоподібної залози) спостерігається тахікардія та схуднення?", "Тиреоїдні гормони прискорюють обмін і підвищують чутливість серця до катехоламінів"),
        ("Який механізм забезпечує антибактеріальну дію пеніцилінів (наприклад, амоксициліну)?", "Блокують транспептидазу й синтез пептидоглікану клітинної стінки"),
        ("Яка анатомічна особливість зумовлює частіше потрапляння сторонніх тіл у правий головний бронх при аспірації?", "Він ширший, коротший і розташований більш вертикально"),
        ("Чому при ураженні мозочка (cerebellum) виникає атаксія, інтенційний тремор та дисметрія?", "Через порушення координації рухів і зіставлення рухового задуму з пропріоцептивним зворотним зв'язком"),
        ("Яким чином амлодипін (блокатор повільних кальцієвих каналів) знижує артеріальний тиск?", "Блокує кальцієві канали артеріол, спричиняючи їх розслаблення та зниження судинного опору"),
        ("Чому при тривалому венозному застої або іммобілізації нижніх кінцівок формуються тромби глибоких вен (тріада Вірхова)?", "Через стаз крові, ушкодження ендотелію та підвищену згортальну здатність крові"),
        ("Який механізм лежить в основі антиагрегантної дії клопідогрелю?", "Незворотно блокує тромбоцитарні рецептори АДФ P2Y12"),
        ("Який механізм дії статинів (аторвастатин, розувастатин) знижує ризик атеросклерозу?", "Пригнічують ГМГ-КоА-редуктазу й посилюють захоплення ЛПНЩ печінкою"),
        ("Чому при підвищенні парціального тиску вуглекислого газу (гіперкапнії) у крові виникає задишка та поглиблення дихання?", "CO₂ змінює pH ліквору й активує центральні хеморецептори довгастого мозку"),
        ("Як діє антидіуретичний гормон (вазопресин) на ниркові канальці?", "Активує V2-рецептори й вбудовує аквапорини-2 у збірних трубочках"),
        ("Який зв'язок існує між портальною системою печінки та системою порожнистих вен при розвитку «голови медузи» на передній черевній стінці?", "Відкриваються портокавальні анастомози через навколопупкові вени"),
        ("Який механізм дії місцевих анестетиків (наприклад, лідокаїну)?", "Блокують потенціалзалежні натрієві канали й припиняють проведення нервового імпульсу"),
        ("Чому при ураженні внутрішнього вуха або присінково-завиткового нерва (VIII пара) виникає системне запаморочення та ністагм?", "Через асиметрію вестибулярних сигналів до ядер стовбура мозку"),
    ]
    for question_text, answer in length_review_overrides:
        if question_text not in {item["question"] for item in questions}:
            continue
        matches = [item for item in questions if item["question"] == question_text]
        if len(matches) != 1:
            raise ValueError(f"Неоднозначне редакційне виправлення довжини відповіді: {subject}/{level}: {question_text}")
        item = matches[0]
        item["options"][item["correctIndex"]] = answer



def apply_answer_length_review_overrides(questions, subject, level):
    """Зберігає перевірені варіанти відповідей після повторного імпорту Word."""
    overrides_path = ROOT / "data" / "answer_length_review_overrides.json"
    if not overrides_path.exists():
        return
    overrides = json.loads(overrides_path.read_text(encoding="utf-8"))
    for override in overrides:
        if (override.get("subject"), override.get("level")) != (subject, level):
            continue
        matches = [item for item in questions if item["question"] == override["question"]]
        # Якщо формулювання питання у Word змінилося, старе редакційне
        # перевизначення не застосовується до нового питання.
        if not matches:
            continue
        if len(matches) != 1:
            raise ValueError(
                f"Неоднозначне перевизначення варіантів відповіді: "
                f"{subject}/{level}: {override['question']}"
            )
        if len(override.get("options", [])) != 4:
            raise ValueError(
                f"Перевизначення має містити 4 варіанти: "
                f"{subject}/{level}: {override['question']}"
            )
        correct_index = override.get("correctIndex")
        if not isinstance(correct_index, int) or not 0 <= correct_index < 4:
            raise ValueError(
                f"Некоректний correctIndex у перевизначенні: "
                f"{subject}/{level}: {override['question']}"
            )
        matches[0]["options"] = list(override["options"])
        matches[0]["correctIndex"] = correct_index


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
        parsed = parse_docx(path)
        apply_clinical_corrections(parsed, subject, level)
        apply_answer_length_review_overrides(parsed, subject, level)
        bank[subject][level] = balance_options(parsed, subject, level)
        print(f"OK: {path.relative_to(ROOT)} — {len(bank[subject][level])} питань")
    missing = [(s, l) for s in sorted(SUBJECTS) for l in LEVELS.values() if len(bank[s][l]) != 50]
    if missing:
        raise SystemExit("Не всі набори мають по 50 питань: " + ", ".join(f"{s}/{l}" for s,l in missing))
    # Public catalog must never contain answer keys or explanations.
    public_bank = {
        subject: {
            level: [{"question": item["question"], "options": item["options"]} for item in questions]
            for level, questions in levels.items()
        }
        for subject, levels in bank.items()
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(public_bank, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Готово: {OUTPUT.relative_to(ROOT)} — {sum(len(q) for v in bank.values() for q in v.values())} питань без ключів відповідей")

if __name__ == "__main__":
    try: main()
    except Exception as error:
        print(f"ПОМИЛКА: {error}", file=sys.stderr)
        raise
