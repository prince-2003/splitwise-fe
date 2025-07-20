import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "@/pages/home";
import Header from "@/components/header";
import ProtectedRoute from "./protectedRoute";
import Dashboard from "@/pages/dashboard";
import GroupDetailsPage from "./pages/group";

function App() {
  return (
    <div className="h-screen flex flex-col bg-[#E5E8EB]">
      <BrowserRouter>
        <Header />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/*" element={<ProtectedRoute />}>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="group/:groupId" element={<GroupDetailsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
