/** Pages the vendor sees. No team header, no test lab, no case list. */
export default function VendorLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="bar">
        <span className="brand">Vendor setup</span>
      </header>
      <main className="vmain">{children}</main>
    </>
  );
}
