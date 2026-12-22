'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="panel panel-body stack" role="alert">
      <h1 className="text-xl font-semibold">This page couldn’t load</h1>
      <p className="subtle">
        Check that PostgreSQL is running and the database migrations are
        applied, then try again.
      </p>
      <div>
        <button className="btn btn-primary" type="button" onClick={reset}>
          Try again
        </button>
      </div>
    </section>
  );
}
