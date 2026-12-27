/**
 * A small document for the tests that run a page's script: markup read into elements, selectors, events that bubble,
 * focus that is lost with its element, forms. Only what the scripts use, and strict where it does not know.
 */
import { compile } from "./small-dom-select.js";

const VOID = new Set(["br", "hr", "img", "input", "link", "meta"]);
const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const plain = (s: string): string => s.replace(/&(?:amp|lt|gt|quot|#39);/gu, (m) => ENTITIES[m] ?? m);
const escaped = (s: string): string => s.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;").replace(/</gu, "&lt;");

/** An event as the scripts read it; `init` sets the keys, the button and the detail. */
export class SmallEvent {
  target: SmallDocument | SmallElement | null = null;
  defaultPrevented = false;
  readonly button: number = 0;
  readonly key: string = "";
  readonly detail: unknown = null;
  constructor(readonly type: string, init: Readonly<Record<string, unknown>> = {}) {
    Object.assign(this, init);
  }
  preventDefault(): void {
    this.defaultPrevented = true;
  }
}
type Listener = (e: SmallEvent) => void;
abstract class Target {
  private readonly listeners = new Map<string, Listener[]>();
  addEventListener(type: string, f: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), f]);
  }
  protected hear(e: SmallEvent): void {
    for (const f of this.listeners.get(e.type) ?? []) f(e);
  }
}

class Text {
  parentElement: SmallElement | null = null;
  constructor(readonly textContent: string) {}
  copy(): Text {
    return new Text(this.textContent);
  }
}
type SmallNode = Text | SmallElement;

export class SmallElement extends Target {
  parentElement: SmallElement | null = null;
  readonly childNodes: SmallNode[] = [];
  readonly content: SmallElement | undefined;
  readonly attrs = new Map<string, string>();
  readonly offsetWidth = 1;
  /** How often the browser was asked to send this form, and how. */
  readonly sent: string[] = [];
  requestSubmit: (() => void) | undefined = () => void this.sent.push("requestSubmit");
  submit = (): void => void this.sent.push("submit");
  private box: boolean | undefined;
  private typed: string | undefined;

  constructor(readonly ownerDocument: SmallDocument, readonly tag: string) {
    super();
    if (tag === "template") this.content = new SmallElement(ownerDocument, "#fragment");
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }
  private flag(name: string, on: boolean): void {
    if (on) this.attrs.set(name, "");
    else this.attrs.delete(name);
  }
  get id(): string {
    return this.attrs.get("id") ?? "";
  }
  set id(v: string) {
    this.attrs.set("id", v);
  }
  get lang(): string {
    return this.attrs.get("lang") ?? "";
  }
  get className(): string {
    return this.attrs.get("class") ?? "";
  }
  set className(v: string) {
    this.attrs.set("class", v);
  }
  get classList(): { contains(n: string): boolean; add(n: string): void; remove(n: string): void } {
    const names = this.className.split(/\s+/u).filter((n) => n !== "");
    return {
      contains: (n) => names.includes(n),
      add: (n) => void (this.className = [...new Set([...names, n])].join(" ")),
      remove: (n) => void (this.className = names.filter((x) => x !== n).join(" ")),
    };
  }
  get hidden(): boolean {
    return this.attrs.has("hidden");
  }
  set hidden(on: boolean) {
    this.flag("hidden", on);
  }
  get open(): boolean {
    return this.attrs.has("open");
  }
  set open(on: boolean) {
    this.flag("open", on);
  }
  get disabled(): boolean {
    return this.attrs.has("disabled");
  }
  get tabIndex(): number {
    return Number(this.attrs.get("tabindex") ?? 0);
  }
  set tabIndex(n: number) {
    this.attrs.set("tabindex", String(n));
  }
  get name(): string {
    return this.attrs.get("name") ?? "";
  }
  get type(): string {
    return this.attrs.get("type") ?? "";
  }
  get checked(): boolean {
    return this.box ?? this.attrs.has("checked");
  }
  set checked(on: boolean) {
    // one radio of a name is chosen in its form, or on the page outside any form
    if (on && this.type === "radio") for (const o of (this.closest("form") ?? this.ownerDocument).querySelectorAll("input")) if (o.type === "radio" && o.name === this.name) o.box = false;
    this.box = on;
  }
  get value(): string {
    const first = this.tag === "select" ? this.querySelector("option[selected]") ?? this.querySelector("option") : this;
    return this.typed ?? first?.getAttribute("value") ?? "";
  }
  set value(v: string) {
    this.typed = v;
  }
  /** What the form holds, as the browser would send it. */
  entries(): [string, string][] {
    const fields = [...this.querySelectorAll("input"), ...this.querySelectorAll("select")];
    return fields.filter((f) => f.name !== "" && !f.disabled && (f.checked || !["radio", "checkbox"].includes(f.type))).map((f) => [f.name, f.value]);
  }

  get parentNode(): SmallElement | null {
    return this.parentElement;
  }
  get children(): SmallElement[] {
    return this.childNodes.filter((n) => n instanceof SmallElement);
  }
  get firstChild(): SmallNode | null {
    return this.childNodes[0] ?? null;
  }
  get firstElementChild(): SmallElement | null {
    return this.children[0] ?? null;
  }
  get nextSibling(): SmallNode | null {
    const all = this.parentElement?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get isConnected(): boolean {
    return this.ownerDocument.documentElement.contains(this);
  }
  contains(x: unknown): boolean {
    for (let n = x as SmallNode | null; n instanceof SmallElement; n = n.parentElement) if (n === this) return true;
    return false;
  }
  insertBefore(node: SmallNode, before: SmallNode | null): void {
    take(node);
    const at = before === null ? this.childNodes.length : this.childNodes.indexOf(before);
    if (at < 0) throw new Error("small-dom: no such child");
    this.childNodes.splice(at, 0, node);
    node.parentElement = this;
  }
  appendChild(node: SmallNode): void {
    this.insertBefore(node, null);
  }
  replaceWith(node: SmallElement): void {
    this.parentElement?.insertBefore(node, this);
    this.remove();
  }
  remove(): void {
    take(this);
  }
  get textContent(): string {
    return this.childNodes.map((n) => n.textContent).join("");
  }
  set textContent(v: string) {
    this.childNodes.slice().forEach(take);
    if (v !== "") this.appendChild(new Text(v));
  }
  get innerHTML(): string {
    return (this.content ?? this).childNodes.map((n) => (n instanceof SmallElement ? n.outerHTML : escaped(n.textContent))).join("");
  }
  set innerHTML(html: string) {
    const into = this.content ?? this;
    into.childNodes.slice().forEach(take);
    read(this.ownerDocument, html, into);
  }
  get outerHTML(): string {
    const attrs = [...this.attrs].map(([k, v]) => ` ${k}="${escaped(v)}"`).join("");
    return `<${this.tag}${attrs}>${VOID.has(this.tag) ? "" : `${this.innerHTML}</${this.tag}>`}`;
  }
  copy(into: SmallDocument = this.ownerDocument): SmallElement {
    const e = new SmallElement(into, this.tag);
    for (const [k, v] of this.attrs) e.attrs.set(k, v);
    for (const c of this.childNodes) e.appendChild(c instanceof SmallElement ? c.copy(into) : c.copy());
    return e;
  }

  closest(selector: string): SmallElement | null {
    const test = compile(selector);
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the walk up starts at the element itself
    for (let e: SmallElement | null = this; e !== null; e = e.parentElement) if (test(e, this)) return e;
    return null;
  }
  querySelectorAll(selector: string): SmallElement[] {
    const test = compile(selector);
    const under = (e: SmallElement): SmallElement[] => e.children.flatMap((c) => [...(test(c, this) ? [c] : []), ...under(c)]);
    return under(this);
  }
  querySelector(selector: string): SmallElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  focus(): void {
    if (this.isConnected) this.ownerDocument.focused = this;
  }
  /** Sends an event up to the document; false when a listener prevented it. */
  dispatchEvent(e: SmallEvent): boolean {
    e.target = this;
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the event starts at the element itself
    for (let up: SmallElement | null = this; up !== null; up = up.parentElement) up.hear(e);
    if (this.isConnected) this.ownerDocument.reach(e);
    return !e.defaultPrevented;
  }
}

/** Takes a node out of its place; the focus inside it is lost. */
function take(node: SmallNode): void {
  const from = node.parentElement;
  if (from === null) return;
  if (node instanceof SmallElement && node.contains(node.ownerDocument.focused)) node.ownerDocument.focused = null;
  from.childNodes.splice(from.childNodes.indexOf(node), 1);
  node.parentElement = null;
}

const TOKEN = /<\/([a-z][\w-]*)\s*>|<([a-z][\w-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*>|[^<]+/giu;
/** Reads our own markup (every value quoted, every element closed) into `into`. */
function read(doc: SmallDocument, html: string, into: SmallElement): void {
  const open: { readonly tag: string; readonly into: SmallElement }[] = [{ tag: "", into }];
  let length = 0;
  for (const [text, end, tag, attrs = ""] of html.matchAll(TOKEN)) {
    length += text.length;
    const top = open.at(-1)!;
    if (end !== undefined) {
      if (open.pop()?.tag !== end || open.length === 0) throw new Error(`small-dom: ${text} closes nothing in ${html.slice(0, 80)}`);
    } else if (tag === undefined) top.into.appendChild(new Text(plain(text)));
    else {
      const e = new SmallElement(doc, tag);
      for (const [, name = "", value = ""] of attrs.matchAll(/([^\s=]+)(?:="([^"]*)")?/gu)) e.setAttribute(name, plain(value));
      top.into.appendChild(e);
      if (!VOID.has(tag)) open.push({ tag, into: e.content ?? e });
    }
  }
  if (length !== html.length || open.length !== 1) throw new Error(`small-dom: markup it cannot read: ${html.slice(0, 80)}`);
}

export class SmallDocument extends Target {
  readonly documentElement = new SmallElement(this, "html");
  readonly body = new SmallElement(this, "body");
  hidden = false;
  title = "";
  focused: SmallElement | null = null;
  /** Every event a script told the page, in order. */
  readonly told: SmallEvent[] = [];
  constructor(html: string, lang = "de") {
    super();
    this.documentElement.setAttribute("lang", lang);
    this.documentElement.appendChild(this.body);
    this.body.innerHTML = html;
  }
  get activeElement(): SmallElement {
    return this.focused ?? this.body;
  }
  getElementById(id: string): SmallElement | null {
    return id === "" ? null : (this.querySelectorAll("[id]").find((e) => e.id === id) ?? null);
  }
  querySelectorAll(selector: string): SmallElement[] {
    return this.documentElement.querySelectorAll(selector);
  }
  querySelector(selector: string): SmallElement | null {
    return this.documentElement.querySelector(selector);
  }
  createElement(tag: string): SmallElement {
    return new SmallElement(this, tag);
  }
  importNode(e: SmallElement): SmallElement {
    return e.copy(this);
  }
  /** An event that came up from an element. */
  reach(e: SmallEvent): void {
    this.hear(e);
  }
  dispatchEvent(e: SmallEvent): boolean {
    e.target = this;
    this.told.push(e);
    this.hear(e);
    return true;
  }
}
