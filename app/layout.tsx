import "@fontsource-variable/dm-sans";
import "./style.css";
export const metadata = {
  title: "Krikbuzz Live · India vs Australia",
  description:
    "Follow a simulated T20, predict the next over and ask the match.",
  manifest: "/manifest.webmanifest",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
import "./match.css";
