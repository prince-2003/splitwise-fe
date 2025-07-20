import { getGroups } from "@/api/group";
import { EmptyGroupsState, GroupCard, GroupCardSkeleton, type Group } from "@/components/cards";
import { UseGroupStore, UseUserStore } from "@/utils/store";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";


const Dashboard = () => {
  const { user } = UseUserStore();
  const {groups, setGroups} = UseGroupStore();
  const [isLoading, setIsLoading] = useState(true);
  const Navigate = useNavigate();

  useEffect(() => {
    document.title = "Dashboard - Splitr";
    if (user) {
      const fetchGroups = async () => {
        try {
          setIsLoading(true);
          const response = await getGroups(user.id);
          if (response.ok) {
            const data = await response.json();
            if (data) {
              setGroups(data);
            }
          } else {
            console.error("Failed to fetch groups");
          }
        } catch (error) {
          console.error("Error fetching groups:", error);
        } finally {
          setIsLoading(false);
        }
      };
      fetchGroups();
    } else {
      setIsLoading(false);
    }
  }, [user]);

  const handleGroupClick = (group: Group) => {
    console.log("Clicked group:", group);
    Navigate(`/group/${group._id}`)

  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl space-y-4">
          <div className="h-6 sm:h-8 bg-gray-200 rounded-md w-32 sm:w-48 animate-pulse mb-6"></div>
          {[...Array(3)].map((_, index) => (
            <GroupCardSkeleton key={index} />
          ))}
        </div>
      </div>
    );
  }

  return (

      <div className="flex items-center  h-full overflow-y-auto justify-center p-6  ">
        {groups.length === 0 ? (
          <EmptyGroupsState />
        ) : (
          <div className="w-full max-w-4xl pt-10">
            <div className="flex flex-row sm:items-center justify-between md:mb-4 mb-6 gap-2">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Your Groups</h2>
              <span className="text-xs sm:text-sm text-gray-500">
                {groups.length} {groups.length === 1 ? "group" : "groups"}
              </span>
            </div>

            <div className="flex flex-col gap-4 sm:gap-6 pb-6">
              {groups.map((group) => (
                <GroupCard
                  key={group._id}
                  group={group}
                  onClick={handleGroupClick}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    
  );
};

export default Dashboard;