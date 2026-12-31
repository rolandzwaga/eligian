/**
 * The row of the preview that sends a message by hand (spec 067), to try a presentation without
 * the one it talks to. It takes part as another presentation on the channel, so Eligius compares
 * the message with its declaration and keeps a `kept` one for who opens later.
 */
import {
  Eventbus,
  type IMessageDeclaration,
  type IMessagesConfiguration,
  type IMessageTransport,
  MessageAdapter,
  type TMessageArgumentType,
} from 'eligius';

const INPUT_TYPES: Readonly<Record<TMessageArgumentType, string>> = {
  string: 'text',
  number: 'number',
  boolean: 'checkbox',
};
const ARGUMENT_NAMES: Readonly<Record<TMessageArgumentType, string>> = {
  string: 'text',
  number: 'number',
  boolean: 'true or false',
};

/** What the row was made for: after a recompile with the same messages, what was typed stays. */
const shown = new WeakMap<HTMLElement, string>();
/** The sender of the row, which leaves the channel when there is a new one. */
const senders = new WeakMap<HTMLElement, MessageAdapter>();

const argumentInput = (document: Document, type: TMessageArgumentType, index: number) => {
  const input = document.createElement('input');
  const name = `Argument ${index + 1} (${ARGUMENT_NAMES[type]})`;
  input.type = INPUT_TYPES[type];
  input.setAttribute('aria-label', name);
  input.title = name;
  input.placeholder = ARGUMENT_NAMES[type];
  if (type === 'number') {
    input.step = 'any';
    input.required = true;
  }
  return input;
};

const valueOf = (input: HTMLInputElement): string | number | boolean =>
  input.type === 'checkbox'
    ? input.checked
    : input.type === 'number'
      ? input.valueAsNumber
      : input.value;

function buildRow(row: HTMLElement, declarations: readonly IMessageDeclaration[]): void {
  const document = row.ownerDocument;
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Message');
  select.append(...declarations.map(({ name }) => new Option(name, name)));
  const inputs = document.createElement('span');
  const button = document.createElement('button');
  button.type = 'submit';
  button.textContent = 'Send message';

  const fillInputs = () => {
    const types = declarations[select.selectedIndex]?.argumentTypes ?? [];
    inputs.replaceChildren(...types.map((type, index) => argumentInput(document, type, index)));
  };
  select.addEventListener('change', fillInputs);
  fillInputs();
  row.replaceChildren(select, inputs, button);
  row.onsubmit = event => {
    event.preventDefault();
    senders.get(row)?.send(select.value, [...inputs.querySelectorAll('input')].map(valueOf));
  };
}

/** Shows the row for the messages of the presentation, or hides it when there are none. */
export function showMessageSender(
  row: HTMLElement,
  messages: IMessagesConfiguration | undefined,
  transport: (channel: string) => IMessageTransport
): void {
  senders.get(row)?.disconnect();
  senders.delete(row);
  row.hidden = !messages?.declarations.length;
  if (!messages || row.hidden) return;

  const sender = new MessageAdapter({ on: () => () => {} }, new Eventbus(), messages, transport);
  sender.connect();
  senders.set(row, sender);

  const key = JSON.stringify(messages.declarations);
  if (shown.get(row) === key) return;
  shown.set(row, key);
  buildRow(row, messages.declarations);
}
