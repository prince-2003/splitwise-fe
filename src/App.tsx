import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "@/pages/home";
import Header from "@/components/header";

function App() {
  return (
    <div className="h-screen flex flex-col bg-[#E5E8EB]">
      <Header />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
