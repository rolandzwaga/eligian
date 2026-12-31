/** The list of what is wrong: what the language server found, and what failed while it played */
export interface Problem {
  readonly kind: 'Error' | 'Warning' | 'While playing';
  readonly message: string;
  readonly file?: string;
  /** From 0, as in the protocol of the language server */
  readonly position?: { readonly line: number; readonly character: number };
}

const RANK: Readonly<Record<Problem['kind'], number>> = {
  Error: 0,
  'While playing': 1,
  Warning: 2,
};
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function showProblems(
  list: HTMLElement,
  summary: HTMLElement,
  problems: readonly Problem[],
  {
    program,
    open,
    counter,
  }: {
    readonly program: string;
    readonly open: (problem: Problem) => void;
    /** In the button of the view with the list, which a phone does not show beside the code */
    readonly counter: HTMLElement;
  }
): void {
  const count = problems.length;
  const text = count === 0 ? 'No problems' : `${count} problem${count === 1 ? '' : 's'}`;
  // A screen reader says it again with every change, also one to the same text
  if (summary.textContent !== text) summary.textContent = text;
  counter.textContent = count === 0 ? '' : `, ${text}`;
  list.replaceChildren(
    ...[...problems]
      .sort((a, b) => RANK[a.kind] - RANK[b.kind])
      .map(problem => {
        const { kind, message, file, position } = problem;
        const item = document.createElement('li');
        const button = item.appendChild(document.createElement('button'));
        button.type = 'button';
        button.className = kind === 'Warning' ? 'warning' : 'error';
        button.disabled = !position;
        const where = [
          file && file !== program ? baseName(file) : '',
          position ? `line ${position.line + 1}` : '',
        ].filter(Boolean);
        const place = button.appendChild(document.createElement('b'));
        place.textContent = [kind, ...where].join(', ');
        button.append(` ${message}`);
        button.addEventListener('click', () => open(problem));
        return item;
      })
  );
}
