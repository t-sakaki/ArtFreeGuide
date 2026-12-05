/**
 * A returning visitor's interests, shown beside the shared guide.
 * The guide text itself stays the cache shared by every visitor.
 */
export default function VisitorPreface({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="text-[11px] leading-relaxed text-teal-200/90 font-sans text-center px-2">
      {text}
    </p>
  );
}
