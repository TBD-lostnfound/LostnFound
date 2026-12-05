// The copyright line at the bottom of every page.
export const COPYRIGHT = `© ${new Date().getFullYear()} FoundYou. All rights reserved.`;

export default function SiteFooter() {
  return (
    <footer className="fy-site-footer">
      <span>{COPYRIGHT}</span>
      <a href="/about">About</a>
    </footer>
  );
}
