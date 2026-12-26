import { useLayoutEffect, useRef } from 'preact/hooks';

/** Keeps a list at its newest row, unless the user scrolled up to read. */
export function useFollow(newest: number | undefined) {
  const list = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useLayoutEffect(() => {
    if (following.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [newest]);
  const onScroll = () => {
    if (!list.current) return;
    const { scrollTop, scrollHeight, clientHeight } = list.current;
    following.current = scrollHeight - scrollTop - clientHeight < 8;
  };
  return { list, onScroll };
}
