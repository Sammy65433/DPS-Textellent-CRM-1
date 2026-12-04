import { Fragment } from "react";

// Minimal markdown renderer: supports **bold**, *italic*, headings,
// "-"/"*" bullets, numbered lists, and blank-line spacing.
export default function MarkdownText({ text, className }) {
    if (!text) return null;
    const lines = String(text).split("\n");
    const blocks = [];
    let bullets = [];
    let ordered = [];

    const renderInline = (str) => {
        const parts = str.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
        return parts.map((part, i) => {
            if (part.startsWith("**") && part.endsWith("**")) {
                return <strong key={i}>{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith("*") && part.endsWith("*")) {
                return <em key={i}>{part.slice(1, -1)}</em>;
            }
            return <Fragment key={i}>{part}</Fragment>;
        });
    };

    const flushLists = (key) => {
        if (bullets.length) {
            blocks.push(
                <ul key={`ul-${key}`} className="markdown-list">
                    {bullets.map((b, i) => (
                        <li key={i}>{renderInline(b)}</li>
                    ))}
                </ul>
            );
            bullets = [];
        }
        if (ordered.length) {
            blocks.push(
                <ol key={`ol-${key}`} className="markdown-list">
                    {ordered.map((b, i) => (
                        <li key={i}>{renderInline(b)}</li>
                    ))}
                </ol>
            );
            ordered = [];
        }
    };

    lines.forEach((line, idx) => {
        const trimmed = line.trim();

        const bullet = /^[-*•]\s+(.+)$/.exec(trimmed);
        if (bullet) {
            if (ordered.length) flushLists(idx);
            bullets.push(bullet[1].trim());
            return;
        }

        const numbered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
        if (numbered) {
            if (bullets.length) flushLists(idx);
            ordered.push(numbered[1].trim());
            return;
        }

        flushLists(idx);

        if (trimmed === "") {
            blocks.push(<div key={`sp-${idx}`} className="markdown-spacer" />);
            return;
        }

        const heading = /^#{1,4}\s+(.+)$/.exec(trimmed);
        if (heading) {
            blocks.push(
                <p key={`h-${idx}`} className="markdown-para fw-bold">
                    {renderInline(heading[1])}
                </p>
            );
            return;
        }

        blocks.push(
            <p key={`p-${idx}`} className="markdown-para">
                {renderInline(trimmed)}
            </p>
        );
    });

    flushLists(lines.length);

    return <div className={className}>{blocks}</div>;
}
