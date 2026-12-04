import { Fragment } from "react";
import {
    FaUser,
    FaClipboardList,
    FaExclamationTriangle,
    FaStethoscope,
} from "react-icons/fa";
import { parseBrief } from "../utils/prepBriefParser";

const SECTION_ICONS = [
    { test: /client|situation|profile|circumstance/i, Icon: FaUser },
    { test: /topic|agenda|discuss|review/i, Icon: FaClipboardList },
    { test: /red flag|follow|concern|risk|action/i, Icon: FaExclamationTriangle },
];

function iconFor(title) {
    const match = SECTION_ICONS.find((item) => item.test.test(title));
    return match ? match.Icon : FaStethoscope;
}

function renderInline(text) {
    const parts = String(text || "").split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return parts.map((part, index) => {
        if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={index}>{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith("*") && part.endsWith("*")) {
            return <em key={index}>{part.slice(1, -1)}</em>;
        }
        return <Fragment key={index}>{part}</Fragment>;
    });
}

export default function PrepBrief({ text }) {
    const sections = parseBrief(text);

    if (!sections.length) {
        return <p className="prep-brief-empty">No prep brief available.</p>;
    }

    return (
        <div className="prep-brief">
            {sections.map((section, index) => {
                const Icon = iconFor(section.title);
                return (
                    <section className="prep-brief-section" key={`${section.title}-${index}`}>
                        <h4 className="prep-brief-title">
                            <span className="prep-brief-icon" aria-hidden="true">
                                <Icon />
                            </span>
                            {section.title}
                        </h4>

                        {section.body && (
                            <p className="prep-brief-text">{renderInline(section.body)}</p>
                        )}

                        {section.items.length > 0 && (
                            <ul className="prep-brief-list">
                                {section.items.map((item, itemIndex) => (
                                    <li
                                        key={itemIndex}
                                        className={
                                            item.level > 1
                                                ? "prep-brief-item prep-brief-item--sub"
                                                : "prep-brief-item"
                                        }
                                    >
                                        {renderInline(item.text)}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
