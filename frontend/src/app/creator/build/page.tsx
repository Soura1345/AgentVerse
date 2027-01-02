import { Creator } from "../../creator";

export default async function Build({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; mode?: string }>;
}) {
  const { id, mode } = await searchParams;
  return (
    <Creator build={{ id: id ? Number(id) : undefined, mode: mode || "new" }} />
  );
}
