import  { useState } from 'react';
import Modal from './modals';
import { PiPlus, PiTrash } from "react-icons/pi";
import type { Group } from './header';
import Button from './button';
import { createGroup } from '@/api/group';
import { UseUserStore } from '@/utils/store';

const CATEGORIES = [
  'trip', 'travel', 'vacation', 'rent', 'apartment', 'house', 
  'food', 'restaurant', 'groceries', 'shopping', 'party', 
  'entertainment', 'utilities', 'office'
];

export default function NewGroupModal({ isOpen, onClose } : {
  isOpen: boolean;
  onClose: () => void;
}) {
    const {user} = UseUserStore();
  const [formData, setFormData] = useState<Group>({
    name: '',
    category: 'trip',
    members: [{ name: '', email: '' }]
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));

    if (errors[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: ''
      }));
    }
  };

  const handleMemberChange = (index: number, field: string, value: string) => {
    const updatedMembers = formData.members.map((member, i) => 
      i === index ? { ...member, [field]: value } : member
    );
    setFormData(prev => ({
      ...prev,
      members: updatedMembers
    }));
    
    // Clear member errors
    if (errors[`member_${index}_${field}`]) {
      setErrors(prev => ({
        ...prev,
        [`member_${index}_${field}`]: ''
      }));
    }
  };

  const addMember = () => {
    setFormData(prev => ({
      ...prev,
      members: [...prev.members, { name: '', email: '' }]
    }));
  };

  const removeMember = (index: number) => {
    if (formData.members.length > 1) {
      setFormData(prev => ({
        ...prev,
        members: prev.members.filter((_, i) => i !== index)
      }));
    }
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};

    // Validate group name
    if (!formData.name.trim()) {
      newErrors.name = 'Group name is required';
    }

    // Validate category
    if (!formData.category) {
      newErrors.category = 'Category is required';
    }

    // Validate members
    formData.members.forEach((member, index) => {
      if (!member.name.trim()) {
        newErrors[`member_${index}_name`] = 'Name is required';
      }
      if (!member.email.trim()) {
        newErrors[`member_${index}_email`] = 'Email is required';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email)) {
        newErrors[`member_${index}_email`] = 'Invalid email format';
      }
    });

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if(user){formData.members.push({ name: user.name, email: user.email  });
    }
    if (validateForm()) {
      createGroup(formData);
    console.log('Group Data:', formData);
    window.location.reload();
      handleClose();
    }
  };

  const handleClose = () => {
    setFormData({
      name: '',
      category: 'trip',
      members: [{ name: '', email: '' }]
    });
    setErrors({});
    onClose();
  };

  return (
    <Modal 
      isOpen={isOpen} 
      onClose={handleClose} 
      title="Create New Group"
      maxWidth="max-w-lg"
    >
      <form className="space-y-6">
        {/* Group Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Group Name *
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => handleInputChange('name', e.target.value)}
            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
              errors.name ? 'border-red-500' : 'border-gray-300'
            }`}
            placeholder="Enter group name"
          />
          {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
        </div>

        {/* Category */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Category *
          </label>
          <select
            value={formData.category}
            onChange={(e) => handleInputChange('category', e.target.value)}
            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
              errors.category ? 'border-red-500' : 'border-gray-300'
            }`}
          >
            <option value="">Select a category</option>
            {CATEGORIES.map(category => (
              <option key={category} value={category}>
                {category.charAt(0).toUpperCase() + category.slice(1)}
              </option>
            ))}
          </select>
          {errors.category && <p className="text-red-500 text-xs mt-1">{errors.category}</p>}
        </div>

        {/* Members */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <label className="block text-sm font-medium text-gray-700">
              Members *
            </label>
            <button
              type="button"
              onClick={addMember}
              className="flex items-center gap-1 text-blue-500 hover:text-blue-600 text-sm font-medium"
            >
              <PiPlus size={16} />
              Add Member
            </button>
          </div>

          <div className="space-y-3 max-h-60 overflow-y-auto">
            {formData.members.map((member, index) => (
              <div key={index} className="border border-gray-200 rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-600">
                    Member {index + 1}
                  </span>
                  {formData.members.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMember(index)}
                      className="text-red-500 hover:text-red-600 p-1"
                    >
                      <PiTrash size={16} />
                    </button>
                  )}
                </div>
                
                <div className="space-y-2">
                  <div>
                    <input
                      type="text"
                      value={member.name}
                      onChange={(e) => handleMemberChange(index, 'name', e.target.value)}
                      className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                        errors[`member_${index}_name`] ? 'border-red-500' : 'border-gray-300'
                      }`}
                      placeholder="Member name"
                    />
                    {errors[`member_${index}_name`] && (
                      <p className="text-red-500 text-xs mt-1">{errors[`member_${index}_name`]}</p>
                    )}
                  </div>
                  
                  <div>
                    <input
                      type="email"
                      value={member.email}
                      onChange={(e) => handleMemberChange(index, 'email', e.target.value)}
                      className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                        errors[`member_${index}_email`] ? 'border-red-500' : 'border-gray-300'
                      }`}
                      placeholder="Member email"
                    />
                    {errors[`member_${index}_email`] && (
                      <p className="text-red-500 text-xs mt-1">{errors[`member_${index}_email`]}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Buttons */}
        <div className="flex justify-between pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={handleClose}
            className="flex px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium"
          >
            Cancel
          </button>
          <Button
            text="Create Group"
            onClick={handleSubmit}
            
          />
        </div>
      </form>
    </Modal>
  );
}