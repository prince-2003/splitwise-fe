import { UseUserStore } from "@/utils/store";
import { GiTakeMyMoney } from "react-icons/gi";
import { useLocation, useNavigate } from "react-router-dom";
import avatar from "@/assets/avatar.png";
import { PiPlus } from "react-icons/pi";
import { useState } from "react";
import NewGroupModal from "./addGroup";
import Button from "./button";

export interface Group {
  name: string;
  category: 'trip' | 'travel' | 'vacation' | 'rent' | 'apartment' | 'house' | 
            'food' | 'restaurant' | 'groceries' | 'shopping' | 'party' | 
            'entertainment' | 'utilities' | 'office' | 'other';
  members: { name: string; email: string }[];
}

export default function Header() {
  const { user, clearUser } = UseUserStore();
  const location = useLocation();
  const Navigate = useNavigate();
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState(false);

  const handleLogout = () => {
    clearUser();
    Navigate("/");
  };

  const handleNewGroup = () => {
    setIsNewGroupModalOpen(true);
  };

  

  return (
    <>
      <header className="shadow-md text-[#121417] p-4 flex justify-between items-center ">
        <div className="flex text-2xl font-medium items-center gap-2">
          <GiTakeMyMoney />
          <h1>Splitr</h1>
        </div>
        {user && (
          <nav className="flex justify-between items-center gap-6">
            <div className="flex items-center">
              {location.pathname === "/dashboard" && (
                <Button 
                  text="New Group"
                  onClick={handleNewGroup}
                  icon={<PiPlus />}
                />
              )}
              {location.pathname.startsWith("/group") && (
                <h1 className="cursor-pointer font-medium" onClick={() => Navigate("/dashboard")}>Dashboard</h1>
              )}
            </div>
            
            <div className="flex items-center relative group">
              <img
                src={avatar}
                alt="User Avatar"
                className="w-10 h-10 rounded-full cursor-pointer border-2 border-gray-200 hover:border-gray-300 transition-colors"
              />
              
              <div className="absolute top-15 right-0 bg-[#f0f3f6] shadow-xl rounded-lg border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-20 min-w-[200px]">
                
                <div className="absolute -top-1 right-3 w-4 h-4 bg-[#f0f3f6] border-l border-t border-gray-200 transform rotate-45"></div>
                
                <div className="p-4">
                  <div className="text-gray-800 font-medium text-sm mb-1">{user.name}</div>
                  <div className="text-gray-500 text-xs mb-3 truncate">{user.email}</div>
                  <button 
                    className="w-full bg-red-500 text-white hover:bg-red-600 active:bg-red-700 px-3 py-2 rounded-md text-sm font-medium transition-colors duration-200" 
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              </div>
            </div>
          </nav>
        )}
      </header>

      {/* New Group Modal */}
      <NewGroupModal
        isOpen={isNewGroupModalOpen}
        onClose={() => setIsNewGroupModalOpen(false)}
      
      />
    </>
  );
}