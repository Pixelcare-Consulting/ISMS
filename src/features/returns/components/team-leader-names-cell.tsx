/** "TL NAME" cell in the Returns lists: every Team Leader of the branch, or a dash. */
export function TeamLeaderNamesCell({ names }: { names: readonly string[] }) {
  if (names.length === 0) return <span className="text-muted-foreground">—</span>;
  const text = names.join(", ");
  return (
    <span className="block max-w-44 truncate" title={text}>
      {text}
    </span>
  );
}
