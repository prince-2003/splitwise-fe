import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { UseGroupStore, UseUserStore } from "@/utils/store";
import { FaUsers, FaEdit, FaPlus } from "react-icons/fa";
import { MdRestaurant, MdHotel, MdLocalGasStation, MdShoppingCart } from "react-icons/md";
import { BiMoney } from "react-icons/bi";
import { getCategoryImage, type Member } from '@/components/cards';
import { getGroupExpensesById, getGroupSettlement } from '@/api/group';
import AddExpenseModal from '@/components/addExpense';



interface SplitDetail {
  
    id: string;
  share: number;
  _id: string;
}

interface Expense {
  _id: string;
  group: string;
  description: string;
  amount: number;
  paid_by: {
    _id: string;
    email: string;
    name: string;
  };
  split_details: SplitDetail[];
  createdAt: string;
  updatedAt: string;
  __v: number;
}

interface Settlement {
  from: string; 
  to: string;
  amount: number;
}



const GroupDetailsPage = () => {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user } = UseUserStore();
  
  const {groups} = UseGroupStore();
   const group = groups.find(g => g._id === groupId);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'add' | 'edit'>('add');
    const [expenseId, setExpenseId] = useState<string | null>(null);

  useEffect(() => {
    const fetchGroupData = async () => {
        if (!groupId) return;
        
        try {
            setIsLoading(true);
            
           
            if (group) {
                document.title = `${group.name} - Splitr`;
            }

            const expensesResponse = await getGroupExpensesById(groupId);
            if (expensesResponse.ok) {
                const expensesData = await expensesResponse.json();
                setExpenses(expensesData);
            }

            
            const settlementsResponse = await getGroupSettlement(groupId);
            if (settlementsResponse.ok) {
                const settlementsData = await settlementsResponse.json();
                setSettlements(settlementsData);
            }
        } catch (error) {
            console.error('Error fetching group data:', error);
        } finally {
            setIsLoading(false);
        }
    };

    fetchGroupData();
  }, [groupId, group]);

  

  const getExpenseIcon = (category: string) => {
    const icons = {
      accommodation: <MdHotel className="w-5 h-5" />,
      food: <MdRestaurant className="w-5 h-5" />,
      transport: <MdLocalGasStation className="w-5 h-5" />,
      shopping: <MdShoppingCart className="w-5 h-5" />,
      default: <BiMoney className="w-5 h-5" />
    };
    
    return icons[category as keyof typeof icons] || icons.default;
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatCurrency = (amount: number) => {
    return `₹${amount.toFixed(2)}`;
  };

  const canEditExpense = (expense: Expense) => {
    return user && expense.paid_by._id === user.id;
  };

  const getUserShareInExpense = (expense: Expense, userId: string) => {
    const userSplit = expense.split_details.find(split => split.id === userId);
    return userSplit ? userSplit.share : 0;
  };

  const getMemberByID = (memberId: string): Member | null => {
    if (group?.members) {
      return group.members.find(member => member._id === memberId) || null;
    }
    return null;
  };

  const handleExpenseEdit = (expense: Expense) => {
    if (canEditExpense(expense)) {
        setExpenseId(expense._id);
        setMode('edit');
        setIsOpen(true);
      
      console.log('Edit expense:', expense._id);
    }
  };

  const handleAddExpense = () => {
    setExpenseId(null);
    setMode('add');
    setIsOpen(true);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 p-4">
        <div className="max-w-4xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-gray-200 rounded w-1/4"></div>
            <div className="h-48 bg-gray-200 rounded-2xl"></div>
            <div className="h-32 bg-gray-200 rounded-xl"></div>
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-20 bg-gray-200 rounded-xl"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!group) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Group not found</h2>
          <button
            onClick={() => navigate('/dashboard')}
            className="text-blue-500 hover:text-blue-600"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-y-auto h-full">
      <div className="">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
          
            <h1 className="text-xl md:text-2xl font-bold text-gray-900">{group.name}</h1>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto p-4 space-y-6">
        <div className="relative rounded-2xl overflow-hidden h-48 sm:h-64">
          <img
            src={getCategoryImage(group.category)}
            alt={group.name}
            className="w-full h-full object-cover"
          />
          
        </div>

        {/* Settlement Plan */}
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Settlement plan</h2>
          {settlements.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500">You're all settled up! 🎉</p>
            </div>
          ) : (
            <div className="space-y-3">
              {settlements.map((settlement, index) => {
                const fromMember = getMemberByID(settlement.from);
                const toMember = getMemberByID(settlement.to);
                
                if (!fromMember || !toMember) return null;
                
                return (
                  <div key={index} className="flex items-center gap-4 p-3 bg-gray-50 rounded-lg">
                    <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                      <span className="text-blue-600 font-medium text-sm">
                        {fromMember.name.charAt(0)}
                      </span>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-gray-900">
                        <span className="font-medium">{fromMember.name == user?.name ? 'You' : fromMember.name}</span> owes{' '}
                        <span className="font-medium">{toMember.name == user?.name ? 'You' : toMember.name}</span>
                      </p>
                      <p className="text-xs text-gray-500">
                        {formatCurrency(settlement.amount)}
                      </p>
                    </div>
                    <button className="text-green-600 text-sm font-medium hover:text-green-700">
                      Settle up
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-center gap-2 mb-4">
            <FaUsers className="w-5 h-5 text-gray-400" />
            <h2 className="text-lg font-semibold text-gray-900">
              Group Members ({group.members.length})
            </h2>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {group.members.map((member) => (
              <div key={member._id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                  <span className="text-blue-600 font-medium text-sm">
                    {member.name.charAt(0)}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-gray-900 truncate">{member.name == user?.name ? 'You' : member.name}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Expenses */}
        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Recent expenses</h2>
            <button
              onClick={handleAddExpense}
              className="bg-blue-500 hidden  hover:bg-blue-600 text-white px-4 py-2 rounded-lg md:flex items-center gap-2 transition-colors"
            >
              <FaPlus className="w-4 h-4" />
              Add expense
            </button>
          </div>

          {expenses.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500 mb-4">No expenses yet</p>
              <button
                onClick={handleAddExpense}
                className="text-blue-500 hover:text-blue-600 font-medium"
              >
                Add the first expense
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {expenses.map((expense) => {
                const isPaidByUser = user && expense.paid_by._id === user.id;
                const userShare = user ? getUserShareInExpense(expense, user.id) : 0;
                
                return (
                  <div
                    key={expense._id}
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 transition-all ${
                      isPaidByUser
                        ? 'bg-green-50 border-green-200 hover:bg-green-100'
                        : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                      isPaidByUser ? 'bg-green-100 text-green-600' : 'bg-blue-100 text-blue-600'
                    }`}>
                      {getExpenseIcon('default')}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-medium text-gray-900 truncate">
                          {expense.description}
                        </h3>
                        {isPaidByUser && (
                          <span className="bg-green-100 text-green-800 text-xs px-2 py-1 rounded-full">
                            Paid by you
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600">
                        Paid by <span className="font-medium">{expense.paid_by.name}</span> • {formatDate(expense.createdAt)}
                      </p>
                      <p className="text-xs text-gray-500">
                        Split between {expense.split_details.length} people
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-semibold text-gray-900">
                        {formatCurrency(expense.amount)}
                      </p>
                      <p className="text-sm text-gray-500">
                        You {isPaidByUser ? 'paid' : 'owe'} {formatCurrency(userShare)}
                      </p>
                    </div>

                    {canEditExpense(expense) && (
                      <button
                        onClick={() => handleExpenseEdit(expense)}
                        className="p-2 text-gray-400 hover:text-gray-600 hover:bg-white rounded-full transition-colors"
                      >
                        <FaEdit className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        
      </div>

      {/* Floating Action Button for Mobile */}
      <button
        onClick={handleAddExpense}
        className="fixed bottom-6 right-6 w-14 h-14 bg-blue-500 hover:bg-blue-600 text-white rounded-full shadow-lg flex items-center justify-center md:hidden transition-colors"
      >
        <FaPlus className="w-6 h-6" />
      </button>
      <AddExpenseModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        group={group}
        mode={mode}
        expense={mode === 'edit' ? expenses.find(exp => exp._id === expenseId) : null}
       />
    </div>
  );
};

export default GroupDetailsPage;