import CommandCenter from "../components/command/CommandCenter";

export const metadata = {
  title: "Daily Market Command | ABC Research Platform",
  description: "Nifty, Bank Nifty, India VIX, cash flows and open equity IPOs from verified feeds.",
};

export default function Home() {
  return <CommandCenter />;
}
