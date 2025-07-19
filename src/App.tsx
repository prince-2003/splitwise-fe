import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "@/pages/home";
import Header from "@/components/header";
import ProtectedRoute from "./protectedRoute";
import Dashboard from "@/pages/dashboard";

function App() {
  return (
    <div className="h-screen flex flex-col bg-[#E5E8EB]">
      <BrowserRouter>
        <Header />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/*" element={<ProtectedRoute />}>
            <Route path="dashboard" element={<Dashboard />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
