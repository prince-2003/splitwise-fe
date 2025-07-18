import { GiTakeMyMoney } from "react-icons/gi";

export default function Header() {
  return (
    <header className="shadow-md text-[#121417] p-4 flex justify-between items-center">
        <div className="flex text-2xl font-medium items-center gap-2"><GiTakeMyMoney />
      <h1 >Splitr</h1></div>
      <nav>
        <ul className="flex space-x-4">
          <li><a href="/" className="hover:underline">Home</a></li>
        </ul>
      </nav>
    </header>
  );
}