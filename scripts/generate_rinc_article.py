from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "docs" / "rinc_article"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def get_font(size: int, bold: bool = False):
    candidates = [
        "C:/Windows/Fonts/timesbd.ttf" if bold else "C:/Windows/Fonts/times.ttf",
        "C:/Windows/Fonts/calibrib.ttf" if bold else "C:/Windows/Fonts/calibri.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
    ]
    for candidate in candidates:
        path = Path(candidate)
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def draw_centered_text(draw, box, text, font, fill, spacing=4):
    left, top, right, bottom = box
    bbox = draw.multiline_textbbox((0, 0), text, font=font, align="center", spacing=spacing)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    x = left + (right - left - width) / 2
    y = top + (bottom - top - height) / 2
    draw.multiline_text((x, y), text, font=font, fill=fill, align="center", spacing=spacing)


def draw_arrow(draw, start, end, fill="#4b5563", width=5):
    draw.line([start, end], fill=fill, width=width)
    ex, ey = end
    sx, sy = start
    dx = ex - sx
    dy = ey - sy
    length = max((dx * dx + dy * dy) ** 0.5, 1)
    ux, uy = dx / length, dy / length
    px, py = -uy, ux
    size = 13
    p1 = (ex, ey)
    p2 = (ex - ux * size - px * size / 2, ey - uy * size - py * size / 2)
    p3 = (ex - ux * size + px * size / 2, ey - uy * size + py * size / 2)
    draw.polygon([p1, p2, p3], fill=fill)


def generate_figure_1(path: Path):
    img = Image.new("RGB", (1600, 920), "#f8fafc")
    draw = ImageDraw.Draw(img)
    title_font = get_font(40, bold=True)
    box_font = get_font(26, bold=True)
    text_font = get_font(21)

    draw.text(
        (60, 36),
        "Архитектура информационной системы VisionOCR для распознавания ориентированных символов",
        font=title_font,
        fill="#0f172a",
    )

    boxes = [
        ((70, 220, 330, 410), "#dbeafe", "Видеопоток\nUSB / IP /\nкамера телефона"),
        ((380, 220, 640, 410), "#fde68a", "Frontend\nReact + Electron\nснимок кадра"),
        ((690, 220, 950, 410), "#fecaca", "Node API\nпроксирование,\nжурналирование"),
        ((1000, 220, 1260, 410), "#dcfce7", "OCR-сервис\nPaddleOCR /\nDeepSeek-VL2"),
        ((1310, 220, 1570, 410), "#e9d5ff", "Хранение\nPostgreSQL /\nlocal history"),
    ]

    for box, color, text in boxes:
        draw.rounded_rectangle(box, radius=26, fill=color, outline="#334155", width=4)
        draw_centered_text(draw, box, text, box_font, "#0f172a")

    for idx in range(len(boxes) - 1):
        box_a = boxes[idx][0]
        box_b = boxes[idx + 1][0]
        start = (box_a[2] + 8, (box_a[1] + box_a[3]) // 2)
        end = (box_b[0] - 8, (box_b[1] + box_b[3]) // 2)
        draw_arrow(draw, start, end)

    panel = (170, 520, 1430, 830)
    draw.rounded_rectangle(panel, radius=28, fill="#ffffff", outline="#94a3b8", width=4)
    draw.text((220, 565), "Ключевые функции системы:", font=box_font, fill="#1e293b")

    items = [
        "1. Захват кадра и выбор источника изображения в настольном приложении.",
        "2. Передача изображения в OCR-модуль без обращения к внешним облачным API.",
        "3. Анализ текста при углах 0, 90, 180 и 270 градусов, а также проверка зеркального варианта.",
        "4. Возврат текста, оценки доверия и координат рамок для наложения на интерфейс.",
        "5. Сохранение результата и последующая выборка истории распознавания.",
    ]
    y = 625
    for item in items:
        draw.ellipse((225, y + 7, 241, y + 23), fill="#2563eb")
        draw.text((270, y), item, font=text_font, fill="#0f172a")
        y += 42

    img.save(path)


def generate_figure_2(path: Path):
    img = Image.new("RGB", (1600, 880), "#ffffff")
    draw = ImageDraw.Draw(img)
    title_font = get_font(38, bold=True)
    box_font = get_font(23, bold=True)
    text_font = get_font(20)

    draw.text(
        (60, 34),
        "Схема выбора лучшей ориентации при распознавании знаковых символов",
        font=title_font,
        fill="#0f172a",
    )

    left = (90, 130, 510, 760)
    middle = (590, 130, 1010, 760)
    right = (1090, 130, 1510, 760)
    for panel in (left, middle, right):
        draw.rounded_rectangle(panel, radius=24, fill="#f8fafc", outline="#cbd5e1", width=3)

    draw.text((195, 160), "Входной кадр", font=box_font, fill="#0f172a")
    draw.rectangle((170, 235, 430, 650), fill="#dbeafe", outline="#64748b", width=2)
    draw.polygon([(205, 580), (305, 310), (395, 345), (300, 620)], fill="#2563eb", outline="#1d4ed8")
    draw.text((212, 430), "A12B", font=get_font(54, bold=True), fill="#ffffff")
    draw.text((150, 690), "Надпись расположена под произвольным углом", font=text_font, fill="#334155")

    draw.text((650, 160), "Набор проверок", font=box_font, fill="#0f172a")
    checks = [
        ("0°", "#dbeafe"),
        ("90°", "#fde68a"),
        ("180°", "#fecaca"),
        ("270°", "#dcfce7"),
        ("mirror", "#ede9fe"),
    ]
    y = 225
    for label, color in checks:
        box = (680, y, 920, y + 82)
        draw.rounded_rectangle(box, radius=18, fill=color, outline="#475569", width=3)
        draw_centered_text(draw, box, f"Распознавание\n{label}", get_font(22, bold=True), "#0f172a")
        y += 98

    draw.text((1135, 160), "Выбор результата", font=box_font, fill="#0f172a")
    score_box = (1160, 250, 1440, 455)
    draw.rounded_rectangle(score_box, radius=22, fill="#ecfeff", outline="#0891b2", width=3)
    draw.text((1200, 285), "Критерий:", font=box_font, fill="#0f172a")
    draw.text((1200, 335), "score = confidence", font=text_font, fill="#0f172a")
    draw.text((1200, 370), "x полнота текста", font=text_font, fill="#0f172a")
    draw.text((1200, 405), "x штраф за зеркало", font=text_font, fill="#0f172a")

    out_box = (1140, 520, 1460, 690)
    draw.rounded_rectangle(out_box, radius=22, fill="#fef3c7", outline="#b45309", width=3)
    draw_centered_text(
        draw,
        out_box,
        "Выход:\nтекст,\nconfidence,\nкоординаты bbox",
        get_font(24, bold=True),
        "#78350f",
    )

    draw_arrow(draw, (510, 445), (590, 445))
    draw_arrow(draw, (1010, 445), (1090, 445))
    img.save(path)


def generate_figure_3(path: Path):
    img = Image.new("RGB", (1600, 900), "#f8fafc")
    draw = ImageDraw.Draw(img)
    title_font = get_font(38, bold=True)
    text_font = get_font(22)

    draw.text(
        (60, 36),
        "Пример визуализации результата распознавания в интерфейсе VisionOCR",
        font=title_font,
        fill="#0f172a",
    )

    window = (110, 120, 1490, 820)
    draw.rounded_rectangle(window, radius=26, fill="#e2e8f0", outline="#475569", width=3)
    sidebar = (110, 120, 360, 820)
    draw.rounded_rectangle(sidebar, radius=26, fill="#0f172a", outline="#0f172a", width=3)
    draw.text((160, 170), "VisionOCR", font=get_font(34, bold=True), fill="#f8fafc")
    draw.text((150, 250), "Dashboard", font=text_font, fill="#cbd5e1")
    draw.text((150, 300), "History", font=text_font, fill="#94a3b8")
    draw.text((150, 350), "Settings", font=text_font, fill="#94a3b8")

    preview = (410, 170, 1060, 720)
    result_panel = (1100, 170, 1440, 720)
    draw.rounded_rectangle(preview, radius=24, fill="#ffffff", outline="#94a3b8", width=3)
    draw.rounded_rectangle(result_panel, radius=24, fill="#ffffff", outline="#94a3b8", width=3)

    draw.rectangle((460, 230, 1010, 660), fill="#dbeafe", outline="#64748b", width=2)
    draw.polygon([(580, 580), (720, 295), (860, 345), (710, 635)], fill="#2563eb", outline="#1d4ed8")
    draw.text((635, 430), "A12B", font=get_font(62, bold=True), fill="#ffffff")

    bbox = (590, 335, 860, 555)
    draw.rounded_rectangle(bbox, radius=14, outline="#ef4444", width=7)
    draw.text((605, 290), "bbox", font=text_font, fill="#b91c1c")

    draw.text((1140, 230), "Результат OCR", font=get_font(28, bold=True), fill="#0f172a")
    lines = [
        "text: A12B",
        "confidence: 0.94",
        "engine: paddleocr",
        "box: xmin, ymin, xmax, ymax",
        "status: сохранено в историю",
    ]
    y = 300
    for line in lines:
        draw.text((1140, y), line, font=text_font, fill="#334155")
        y += 60

    draw.text((470, 745), "Пользователь получает распознанный текст и рамку области интереса", font=text_font, fill="#334155")
    img.save(path)


def set_doc_defaults(document: Document):
    section = document.sections[0]
    section.top_margin = Cm(2)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(2)
    section.right_margin = Cm(2)

    normal_style = document.styles["Normal"]
    normal_style.font.name = "Times New Roman"
    normal_style._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    normal_style.font.size = Pt(12)


def add_paragraph(document: Document, text: str, first_line_indent_cm: float = 1.25):
    p = document.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(first_line_indent_cm)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_after = Pt(0)
    run = p.add_run(text)
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    run.font.size = Pt(12)
    return p


def add_centered(document: Document, text: str, bold=False, size=12):
    p = document.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(0)
    run = p.add_run(text)
    run.bold = bold
    run.font.name = "Times New Roman"
    run._element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    run.font.size = Pt(size)
    return p


def add_image(document: Document, image_path: Path, caption: str):
    document.add_picture(str(image_path), width=Inches(6.2))
    document.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_centered(document, caption, size=11)


def build_article(doc_path: Path, figure_paths):
    document = Document()
    set_doc_defaults(document)

    add_paragraph(document, "УДК 004.932", first_line_indent_cm=0)
    add_centered(
        document,
        "Информационная система распознавания произвольно ориентированных в пространстве знаковых символов",
        bold=True,
        size=14,
    )
    add_centered(document, "Фамилия И. О., Фамилия И. О.", size=12)
    add_centered(document, "Название организации, г. Город", size=12)

    add_paragraph(
        document,
        "Аннотация: в статье рассматривается информационная система распознавания знаковых символов, наблюдаемых на изображениях под произвольным углом. В качестве основы использован проект VisionOCR, объединяющий настольный пользовательский интерфейс, серверное API, локальный OCR-модуль и подсистему хранения результатов. Предлагаемое решение ориентировано на обработку кадров с камер, на которых маркировка может быть развернута, наклонена, частично отражена или получена в условиях неидеального освещения. Особенность системы состоит в последовательной проверке нескольких ориентаций изображения, сравнении результатов по критерию доверия и полноты распознанной строки, а также в возврате координат области локализации для визуального контроля. Описаны структура программного комплекса, логика взаимодействия модулей и практические преимущества применения локального OCR-контура для задач технического зрения.",
        first_line_indent_cm=0,
    )
    add_paragraph(
        document,
        "Ключевые слова: OCR, техническое зрение, знаковые символы, произвольная ориентация, распознавание текста, PaddleOCR, VisionOCR, bounding box, информационная система, анализ изображений.",
        first_line_indent_cm=0,
    )

    paragraphs = [
        "Распознавание знаковых символов на производственных объектах, приборах, упаковке и идентификационных табличках остается одной из наиболее востребованных задач прикладного компьютерного зрения. На практике текстовая маркировка редко располагается строго горизонтально: камера может быть установлена под углом, объект может находиться в наклонном положении, а в ряде случаев надпись фиксируется на цилиндрической или поворотной поверхности. Из-за этого даже качественный алгоритм распознавания, рассчитанный на прямое положение текста, демонстрирует снижение полноты и точности. Для повышения устойчивости требуется не только модель OCR, но и информационная система, способная управлять захватом кадра, подготовкой изображения, проверкой нескольких ориентаций и сохранением результата в форме, пригодной для последующего анализа.",
        "Целью работы является описание и формализация информационной системы распознавания произвольно ориентированных в пространстве знаковых символов, реализованной на основе проекта VisionOCR. Для достижения поставленной цели необходимо решить следующие задачи: определить состав модулей системы; описать поток данных от видеокамеры до итогового результата; раскрыть механизм выбора лучшей ориентации изображения; показать способ возврата координат распознанной области и представления результата в пользовательском интерфейсе. Такой подход позволяет рассматривать проект не только как программный продукт, но и как законченную прикладную схему для построения OCR-систем локального действия.",
        "Разработанная система имеет модульную архитектуру. На уровне клиентского приложения используются React и Electron, обеспечивающие подключение к USB-, IP- и мобильным камерам, отображение видеопотока и запуск процедуры распознавания. Серверная часть на Node.js выполняет роль промежуточного звена: принимает запросы от интерфейса, проксирует изображения в OCR-сервис, фиксирует журналы событий и организует взаимодействие с базой данных PostgreSQL. Непосредственное распознавание выполняется Python-сервисом, в котором задействованы PaddleOCR и дополнительный режим с мультимодальной моделью DeepSeek-VL2. Такое разделение упрощает сопровождение системы и позволяет независимо развивать интерфейс, серверную логику и алгоритмическое ядро. Архитектура комплекса представлена на рисунке 1.",
        "Ключевое требование к системе связано с обработкой текста, расположенного под различными углами. В OCR-сервисе проекта реализован перебор набора базовых ориентаций изображения: 0, 90, 180 и 270 градусов. Для каждой ориентации формируется рабочий вариант кадра, при необходимости дополняемый зеркальным отражением. Затем для всех вариантов запускается процедура распознавания. Такой прием особенно полезен в ситуациях, когда знаковые символы нанесены вертикально, перевернуты или получены фронтальной камерой, создающей зеркальный образ. Вместо жесткой привязки к одной позе объекта система анализирует несколько гипотез и выбирает наиболее информативную.",
        "Перед распознаванием изображение проходит этап предварительной подготовки. В проекте применяются операции улучшения локального контраста и формирования усиленного варианта кадра, что делает слабоконтрастные участки маркировки более заметными. После этого OCR-движок возвращает набор строк с оценкой доверия и координатами четырехугольных областей. На уровне агрегирующей логики результат сворачивается в компактное представление: формируется общая строка текста, вычисляется средний показатель confidence и выбирается вариант с наилучшим значением целевой функции. В данной функции учитываются доверие распознавания, полнота итоговой строки и штраф за зеркальный сценарий, поскольку последний полезен как резервная гипотеза, но обычно менее вероятен в реальном потоке данных.",
        "Существенным достоинством разработанной системы является возврат пространственной локализации результата. Для каждой найденной строки вычисляется bounding box, после чего координаты преобразуются обратно к системе координат исходного изображения. Это необходимо потому, что распознавание может выполняться на повернутом или отраженном варианте кадра. Специальные процедуры обратного преобразования позволяют согласовать координаты с исходной сценой и без искажений наложить рамку на изображение в интерфейсе пользователя. Тем самым система решает сразу две задачи: распознает символы и предоставляет оператору наглядное подтверждение того, где именно была обнаружена маркировка. Логика выбора ориентации и формирования выходных данных показана на рисунке 2.",
        "Пользовательский слой VisionOCR ориентирован на практическое применение в условиях производственного или лабораторного контура. После захвата кадра оператор получает распознанный текст, величину confidence, сведения об используемом OCR-движке и рамку области интереса. Результат может быть сохранен в историю локально или в базе PostgreSQL, что удобно для накопления журналов контроля, повторной проверки распознавания и последующего экспорта. Важной особенностью является автономность: распознавание может выполняться без обращения к внешним облачным сервисам, что снижает зависимость от сети и упрощает внедрение на защищенных рабочих местах.",
        "Практическая ценность системы особенно заметна в задачах, где объект не удается стабилизировать в одной позе: при чтении маркировки с упаковок на конвейере, распознавании серийных номеров на оборудовании, анализе наклонных шильдиков и контрольных надписей на подвижных узлах. В таких условиях традиционная однократная OCR-обработка кадра часто дает неполный текст или пропускает часть символов. Перебор ориентаций, совместный учет уверенности модели и длины распознанной последовательности, а также возврат координат локализации позволяют повысить надежность системы без существенного усложнения пользовательского сценария. Пример итоговой визуализации результата в интерфейсе представлен на рисунке 3.",
        "Таким образом, проект VisionOCR может быть интерпретирован как полноценная информационная система распознавания произвольно ориентированных в пространстве знаковых символов. Ее архитектура обеспечивает непрерывную связь между источником изображения, OCR-модулем, подсистемой хранения и интерфейсом контроля, а алгоритмический контур компенсирует вариативность ориентации текста за счет проверки нескольких преобразованных представлений кадра. Перспективы дальнейшего развития связаны с введением адаптивного отбора углов поворота, более точной геометрической нормализацией наклонных надписей, а также с использованием доменно-специализированных языковых моделей для посткоррекции распознанных последовательностей.",
    ]

    for idx, text in enumerate(paragraphs):
        add_paragraph(document, text)
        if idx == 2:
            add_image(
                document,
                figure_paths[0],
                "Рисунок 1 - Архитектура информационной системы VisionOCR для распознавания ориентированных символов",
            )
        if idx == 5:
            add_image(
                document,
                figure_paths[1],
                "Рисунок 2 - Схема выбора лучшей ориентации изображения при распознавании символов",
            )
        if idx == 7:
            add_image(
                document,
                figure_paths[2],
                "Рисунок 3 - Визуализация результата распознавания и локализации символов в интерфейсе",
            )

    add_paragraph(document, "СПИСОК ЛИТЕРАТУРЫ", first_line_indent_cm=0)
    refs = [
        "Гонсалес Р., Вудс Р. Цифровая обработка изображений. 3-е изд. Москва: Техносфера, 2012. 1104 с.",
        "Szeliski R. Computer Vision: Algorithms and Applications. 2nd ed. Cham: Springer, 2022. 1019 p.",
        "Smith R. An Overview of the Tesseract OCR Engine // Proceedings of ICDAR. 2007. P. 629-633.",
        "Baek J., Lee B., Han D., Yun S., Lee H. Character Region Awareness for Text Detection // Proceedings of CVPR. 2019. P. 9365-9374.",
        "Du Y., Li C., Guo R., Yin X., Liu W., Zhou J., Bai X., Yu C., Zhou Y. PP-OCR: A Practical Ultra Lightweight OCR System // arXiv preprint arXiv:2009.09941. 2020.",
    ]
    for ref in refs:
        add_paragraph(document, ref, first_line_indent_cm=0)

    document.save(doc_path)


def main():
    fig1 = OUT_DIR / "figure_1_architecture.png"
    fig2 = OUT_DIR / "figure_2_orientation_pipeline.png"
    fig3 = OUT_DIR / "figure_3_ui_result.png"

    generate_figure_1(fig1)
    generate_figure_2(fig2)
    generate_figure_3(fig3)

    doc_path = OUT_DIR / "statya_rinc_oriented_symbols.docx"
    build_article(doc_path, [fig1, fig2, fig3])
    print(doc_path)


if __name__ == "__main__":
    main()
