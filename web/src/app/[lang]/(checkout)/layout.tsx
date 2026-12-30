/** Joining screens (canvas 01-03, 09-36): logo and steps only, no site nav or footer. */
export default function CheckoutLayout({ children }: LayoutProps<'/[lang]'>) {
  return <main id="app" className="co-page" tabIndex={-1}>{children}</main>;
}
