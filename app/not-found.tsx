import { HomeLink } from "./home-link";

/** Any address the app doesn't have. Without this, Next's own page has no way home. */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-8 p-6">
      <HomeLink />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Page not found</h1>
        <p>There is no page at this address.</p>
      </div>
    </main>
  );
}
