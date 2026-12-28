import Link from "next/link";

export default function NotFound() {
  return (
    <div className="sheet pad">
      <h2>We could not find this vendor</h2>
      <p className="small" style={{ margin: "6px 0 14px" }}>
        It may have been cleared by a reset in the test lab.
      </p>
      <Link className="btn main" href="/">
        Back to all vendors
      </Link>
    </div>
  );
}
