import "@fontsource-variable/dm-sans";
import "./style.css";
import "./match.css";
export const metadata = {
  title: "Krikbuzz Live · India vs Australia",
  description:
    "Follow a simulated T20, predict the next over and ask the match.",
  manifest: "/manifest.webmanifest",
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#5934ee",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#match">
          Skip to match
        </a>
        {children}
      </body>
    </html>
  );
}
