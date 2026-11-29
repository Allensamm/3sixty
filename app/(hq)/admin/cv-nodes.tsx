"use client";
// Custom CV Studio blocks for Tiptap: a CV header and a role/education entry with
// right-aligned dates, plus a live highlighter for weak phrases and "I/my".
import { Extension, mergeAttributes, Node, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { GripVertical, Trash2 } from "lucide-react";
import { WEAK } from "@/lib/hq/cv-ats";

function Field({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <input
      className={"cv-field " + (className ?? "")}
      value={value}
      placeholder={placeholder}
      spellCheck
      size={Math.max(4, Math.min(80, (value || placeholder).length + 1))}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Chrome({ deleteNode, label }: { deleteNode: () => void; label: string }) {
  return (
    <div className="cv-node-chrome" contentEditable={false}>
      <span className="cv-drag" data-drag-handle title={`Drag ${label}`}><GripVertical /></span>
      <span className="cv-node-label">{label}</span>
      <button type="button" className="cv-node-del" onClick={deleteNode} title={`Remove ${label}`}><Trash2 /></button>
    </div>
  );
}

function HeaderView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const a = node.attrs as { name: string; headline: string; contacts: string };
  return (
    <NodeViewWrapper className={"cv-header" + (selected ? " is-selected" : "")} data-drag-handle={false}>
      <Chrome deleteNode={deleteNode} label="Header" />
      <Field className="cv-name" value={a.name} placeholder="Full name" onChange={(v) => updateAttributes({ name: v })} />
      <Field className="cv-headline" value={a.headline} placeholder="Headline, e.g. Chief Technology Officer · Fintech & Payments" onChange={(v) => updateAttributes({ headline: v })} />
      <Field className="cv-contacts" value={a.contacts} placeholder="email | phone | linkedin.com/in/… | City, Country" onChange={(v) => updateAttributes({ contacts: v })} />
      <div className="cv-header-rule" />
    </NodeViewWrapper>
  );
}

function EntryView({ node, updateAttributes, deleteNode, selected }: ReactNodeViewProps) {
  const a = node.attrs as { title: string; org: string; location: string; dates: string };
  return (
    <NodeViewWrapper className={"cv-entry" + (selected ? " is-selected" : "")}>
      <Chrome deleteNode={deleteNode} label="Entry" />
      <div className="cv-entry-row">
        <Field className="cv-entry-title" value={a.title} placeholder="Role / degree" onChange={(v) => updateAttributes({ title: v })} />
        <Field className="cv-entry-dates" value={a.dates} placeholder="Jan 2020 – Present" onChange={(v) => updateAttributes({ dates: v })} />
      </div>
      <div className="cv-entry-row">
        <Field className="cv-entry-org" value={a.org} placeholder="Company / school" onChange={(v) => updateAttributes({ org: v })} />
        <Field className="cv-entry-loc" value={a.location} placeholder="City · Remote" onChange={(v) => updateAttributes({ location: v })} />
      </div>
    </NodeViewWrapper>
  );
}

const attr = (name: string) => ({ default: "", parseHTML: (el: HTMLElement) => el.getAttribute("data-" + name) ?? "", renderHTML: (a: Record<string, string>) => ({ ["data-" + name]: a[name] }) });

export const CvHeader = Node.create({
  name: "cvHeader",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({ name: attr("name"), headline: attr("headline"), contacts: attr("contacts") }),
  parseHTML: () => [{ tag: "div[data-cv-header]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-cv-header": "" })],
  addNodeView: () => ReactNodeViewRenderer(HeaderView),
});

export const CvEntry = Node.create({
  name: "cvEntry",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({ title: attr("title"), org: attr("org"), location: attr("location"), dates: attr("dates") }),
  parseHTML: () => [{ tag: "div[data-cv-entry]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-cv-entry": "" })],
  addNodeView: () => ReactNodeViewRenderer(EntryView),
});

/** Underlines filler phrases and first-person pronouns as you type. */
export const lintKey = new PluginKey<{ on: boolean }>("cv-lint");
const PRONOUN = /\b(I|me|my|mine|myself)\b/g;
export const CvLint = Extension.create({
  name: "cvLint",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: lintKey,
        state: {
          init: () => ({ on: true }),
          apply: (tr, v) => (tr.getMeta(lintKey) as { on: boolean } | undefined) ?? v,
        },
        props: {
          decorations(state) {
            if (!lintKey.getState(state)?.on) return DecorationSet.empty;
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return;
              const text = node.text;
              for (const [re] of WEAK) {
                const g = new RegExp(re.source, "gi");
                for (let m; (m = g.exec(text)); ) decos.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: "cv-lint-weak", title: "Weak phrase: say what was achieved" }));
              }
              PRONOUN.lastIndex = 0;
              for (let m; (m = PRONOUN.exec(text)); ) decos.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: "cv-lint-pronoun", title: "Drop first-person pronouns" }));
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
