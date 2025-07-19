import { getGroups } from "@/api/group";
import { UseUserStore } from "@/utils/store";
import { useEffect, useState } from "react";
import { FaUsers } from "react-icons/fa";
import { MdGroup } from "react-icons/md";

interface Member {
  _id: string;
  name: string;
}

interface Group {
  _id: string;
  name: string;
  category: string;
  members: Member[];
}

const GroupCardSkeleton = () => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6 animate-pulse">
    <div className="flex flex-col sm:flex-row items-start gap-4">
      <div className="w-full sm:w-16 h-32 sm:h-16 bg-gray-200 rounded-xl"></div>
      <div className="flex-1 w-full">
        <div className="h-5 bg-gray-200 rounded-md w-3/4 mb-2"></div>
        <div className="h-4 bg-gray-200 rounded-md w-1/2 mb-2"></div>
        <div className="h-3 bg-gray-200 rounded-md w-2/3"></div>
      </div>
    </div>
  </div>
);

const GroupCard = ({
  group,
  onClick,
}: {
  group: Group;
  onClick?: (group: Group) => void;
}) => {
  const getCategoryImage = (category?: string) => {
    const categoryImages = {
      trip: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=150&fit=crop&crop=center",
      travel:
        "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=300&h=150&fit=crop&crop=center",
      vacation:
        "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=300&h=150&fit=crop&crop=center",
      rent: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=300&h=150&fit=crop&crop=center",
      apartment:
        "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=300&h=150&fit=crop&crop=center",
      house:
        "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=300&h=150&fit=crop&crop=center",
      food: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=300&h=150&fit=crop&crop=center",
      restaurant:
        "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=300&h=150&fit=crop&crop=center",
      groceries:
        "https://images.unsplash.com/photo-1542838132-92c53300491e?w=300&h=150&fit=crop&crop=center",
      shopping:
        "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=300&h=150&fit=crop&crop=center",
      party:
        "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=300&h=150&fit=crop&crop=center",
      entertainment:
        "https://images.unsplash.com/photo-1489599511377-d5e71c4b50ba?w=300&h=150&fit=crop&crop=center",
      utilities:
        "https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=300&h=150&fit=crop&crop=center",
      office:
        "https://images.unsplash.com/photo-1497366216548-37526070297c?w=300&h=150&fit=crop&crop=center",
      default:
        "https://images.unsplash.com/photo-1552581234-26160f608093?w=300&h=150&fit=crop&crop=center",
    };

    if (
      category &&
      categoryImages[category.toLowerCase() as keyof typeof categoryImages]
    ) {
      return categoryImages[
        category.toLowerCase() as keyof typeof categoryImages
      ];
    }

    return categoryImages.default;
  };

  return (
    <div
      className="rounded-2xl shadow-md p-4 sm:p-6 hover:shadow-xl transition-all duration-200 cursor-pointer group bg-white"
      onClick={() => onClick?.(group)}
    >
      <div className="flex flex-col md:flex-row gap-4 md:gap-8 items-start">
        {/* Content Section */}
        <div className="flex-1 min-w-0 flex flex-col justify-start order-2 md:order-1">
          <h3 className="text-xl sm:text-2xl font-bold text-gray-900 mb-2 group-hover:text-blue-700 transition-colors truncate">
            {group.name}
          </h3>
          <div className="flex items-center gap-2 sm:gap-3 text-gray-700 mb-1">
            <FaUsers size={16} className="sm:w-5 sm:h-5" />
            <span className="text-base sm:text-lg">
              {group.members.length}{" "}
              {group.members.length === 1 ? "member" : "members"}
            </span>
          </div>
          <p className="text-sm sm:text-base text-gray-500 truncate">
            {group.members.map((member) => member.name).join(", ")}
          </p>
        </div>
        
        {/* Image Section */}
        <div className="w-full md:w-72 lg:w-96 h-40 sm:h-48 md:h-52 rounded-2xl overflow-hidden group-hover:scale-105 transition-transform duration-200 order-1 md:order-2">
          <img
            src={getCategoryImage(group.category)}
            alt={group.name}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.src =
                "https://images.unsplash.com/photo-1552581234-26160f608093?w=150&h=80&fit=crop&crop=center";
            }}
          />
        </div>
      </div>
    </div>
  );
};

const EmptyGroupsState = () => (
  <div className="text-center px-4">
    <div className="w-20 sm:w-24 h-20 sm:h-24 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
      <MdGroup size={32} className="sm:w-10 sm:h-10 text-gray-400" />
    </div>
    <h3 className="text-lg sm:text-xl font-semibold text-gray-900 mb-2">No groups yet</h3>
    <p className="text-sm sm:text-base text-gray-600 mb-6 max-w-sm mx-auto">
      Create your first group to start splitting expenses with friends and
      family.
    </p>
  </div>
);

const Dashboard = () => {
  const { user } = UseUserStore();
  const [groups, setGroups] = useState<Group[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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