import { useEffect, useState } from "react";
import TbBackground from "@/assets/bgHero.png";
import { createUser } from "@/api/user";
import { UseUserStore } from "@/utils/store";
import { useNavigate } from "react-router-dom";


const Home = () => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const {user, setUser} = UseUserStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      document.title = `Welcome, ${user.name} - Splitr`;
      navigate("/dashboard"); // Redirect to dashboard if user exists
    } else {
      document.title = "Home - Splitr";
    }
  }, [user, navigate]);
  const submitHandler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email) {
      alert("Please fill in all fields.");
      return;
    }
    try {
      const response = await createUser(email, name);
      if (response.ok) {
        const {_id, name, email} = await response.json();
        setUser({ id: _id, name, email });
      } else {
        alert("Failed to create user.");
      }
    } catch (error) {
      console.error("Error creating user:", error);
      alert("An error occurred while creating the user.");
    }
  };

  return (
    <div
      className="flex flex-col relative h-full text-white justify-center items-center bg-no-repeat bg-center bg-cover md:bg-auto md:rounded-3xl overflow-hidden gap-6 px-4"
      style={{ backgroundImage: `url(${TbBackground})` }}
    >
      <div className="flex flex-col items-center text-center z-10 gap-2">
        <h1 className="font-bold text-4xl md:text-6xl text-center">
          {" "}
          Split Expenses, Simply.{" "}
        </h1>
        <p className="font-light text-lg md:text-xl text-center">
          Track group costs, calculate balances, and settle up with ease.
        </p>
      </div>
      <form
        onSubmit={submitHandler}
        className="flex flex-col items-center text-center w-full max-w-sm md:w-[30%] z-10 gap-4"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter Your Name"
          className="p-2 w-full rounded-xl bg-white border border-[#DEE0E3] placeholder:text-[#6B7582] text-black"
        />
        <input
          type="text"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter Your Email"
          className="p-2 w-full rounded-xl bg-white border border-[#DEE0E3] placeholder:text-[#6B7582] text-black"
        />
        <button className="bg-[#DBE8F2] text-black px-6 py-2 rounded-xl hover:bg-[#1A1D23] hover:text-white transition-colors">
          Get Started
        </button>
      </form>
    </div>
  );
};

export default Home;
