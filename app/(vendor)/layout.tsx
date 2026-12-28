/** Pages the vendor sees. No team sidebar, no test lab, no case list. */
export default function VendorLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="bar">
        <span className="brand">
          <svg className="mark" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <rect width="20" height="20" rx="4" fill="currentColor" />
            <rect x="4" y="4" width="5" height="5" rx="1" fill="#fff" />
            <rect x="11" y="4" width="5" height="5" rx="1" fill="#fff" fillOpacity="0.45" />
            <rect x="4" y="11" width="5" height="5" rx="1" fill="#fff" fillOpacity="0.45" />
            <rect x="11" y="11" width="5" height="5" rx="1" fill="#fff" />
          </svg>
          VendorFlow <span className="ps">Vendor setup</span>
        </span>
      </header>
      <main className="vmain">{children}</main>
    </>
  );
}
