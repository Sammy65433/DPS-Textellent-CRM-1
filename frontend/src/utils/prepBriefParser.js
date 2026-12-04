export function cleanText(value) {
    return String(value || "")
        .replace(/^\s*[:–—-]\s*/, "")
        .replace(/\s*\*\*\s*$/, "")
        .trim();
}

const KNOWN_SECTION_LABELS = [
    /^overview$/i,
    /^client situation$/i,
    /^key topics$/i,
    /^red flags?(?:\s*\/\s*follow[- ]?ups?)?$/i,
    /^follow[- ]?ups?$/i,
    /^recommended actions$/i,
    /^next steps$/i,
];

function isKnownSectionLabel(text) {
    return KNOWN_SECTION_LABELS.some((pattern) => pattern.test(text));
}

export function parseBrief(raw) {
    const sections = [];
    let current = null;

    function ensureSection(title = "Overview") {
        if (!current) {
            current = { title, body: "", items: [] };
            sections.push(current);
        }
        return current;
    }

    function startSection(title, body = "") {
        current = {
            title: cleanText(title) || "Overview",
            body: cleanText(body),
            items: [],
        };
        sections.push(current);
    }

    String(raw || "")
        .split("\n")
        .forEach((rawLine) => {
            const line = rawLine.replace(/\r$/, "");
            const trimmed = line.trim();
            if (!trimmed) return;
            if (/^[•\-*–—◦·]+$/.test(trimmed)) return;

            const indent = line.length - line.replace(/^\s+/, "").length;

            const heading = /^#{1,4}\s+(.+)$/.exec(trimmed);
            if (heading) {
                startSection(heading[1]);
                return;
            }

            if (isKnownSectionLabel(trimmed)) {
                startSection(trimmed);
                return;
            }

            const topBullet = /^[•\-*]\s+(.*)$/.exec(trimmed);
            const subBullet = /^[–—◦·]\s*(.*)$/.exec(trimmed);
            const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed);

            let content = trimmed;
            let level = 0;

            if (topBullet) {
                content = topBullet[1].trim();
                level = indent >= 2 ? 2 : 1;
            } else if (subBullet) {
                content = subBullet[1].trim();
                level = 2;
            } else if (numbered) {
                content = numbered[1].trim();
                level = 1;
            }

            const label =
                /^\*\*([^*]+)\*\*\s*:\s*(.*)$/.exec(content) ||
                /^\*\*([^*]+)\*\*\s*$/.exec(content) ||
                /^([A-Z][A-Za-z0-9 /&'()\-]{2,60}):\s*(.*)$/.exec(content);

            if (label) {
                startSection(label[1], label[2]);
                return;
            }

            if (!content) return;

            if (level > 0) {
                ensureSection().items.push({ text: cleanText(content), level });
            } else {
                const plain = cleanText(content);
                if (!plain) return;
                const section = ensureSection();
                section.body = section.body ? `${section.body} ${plain}` : plain;
            }
        });

    return sections.filter(
        (section) =>
            section.body || section.items.length > 0 || section.title !== "Overview"
    );
}
