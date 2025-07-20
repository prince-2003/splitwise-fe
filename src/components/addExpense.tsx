import React, { useState, useEffect } from "react";
import Modal from "./modals";
import { UseUserStore } from "@/utils/store";
import type { Group, Member } from "./cards";
import { addExpenseToGroup, updateExpenseInGroup } from "@/api/group";

interface SplitDetail {
  person: Member;
  share: number;
}

export interface ExpenseFormData {
  amount: string;
  description: string;
  paid_by: string;
  split_details: SplitDetail[];
}

const SPLIT_TYPES = {
  EQUALLY: "equally",
  EXACT_AMOUNTS: "by_exact_amounts",
};

export default function AddExpenseModal({
  isOpen,
  onClose,
  mode = "add",
  expense = null,
  group,
}: {
  isOpen: boolean;
  onClose: () => void;
  group: Group;
  mode?: "add" | "edit";
  // eslint-disable-next-line
  expense?: any;
  
}) {
  const { user } = UseUserStore();

  const [formData, setFormData] = useState<ExpenseFormData>({
    amount: "",
    description: "",
    paid_by: user?.id || "",
    split_details: [],
  });

  const [splitType, setSplitType] = useState(SPLIT_TYPES.EQUALLY);
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<{ [key: string]: string }>({});

  // Initialize form for add/edit mode
  useEffect(() => {
    if (isOpen && group) {
      if (mode === "edit" && expense) {
        const selectedMemberIds = new Set<string>(
          expense.split_details.map((s: { id: string }) =>
            s.id.toString()
          )
        );
        setSelectedMembers(selectedMemberIds);

        const editSplitDetails = group.members.map((member) => {
          const backendSplit = expense.split_details.find(
            // eslint-disable-next-line
            (s: any) =>
              (s.id && typeof s.id === "object"
                ? s.id._id
                : s.id
              ).toString() === member._id.toString()
          );
          return {
            person: member,
            share: backendSplit ? backendSplit.share : 0,
          };
        });

        setFormData({
          amount: expense.amount.toString(),
          description: expense.description,
          paid_by:
            expense.paid_by && typeof expense.paid_by === "object"
              ? expense.paid_by._id
              : expense.paid_by,
          split_details: editSplitDetails,
        });

        setSplitType(SPLIT_TYPES.EXACT_AMOUNTS);
      } else {
        const allMemberIds = new Set(group.members.map((m) => m._id));
        setSelectedMembers(allMemberIds);

        const initialSplitDetails = group.members.map((member) => ({
          person: member,
          share: 0,
        }));

        setFormData((prev) => ({
          ...prev,
          paid_by: user?.id || group.members[0]._id,
          split_details: initialSplitDetails,
        }));
        setSplitType(SPLIT_TYPES.EQUALLY);
      }
    }

  }, [isOpen, group, user, mode, expense]);


  useEffect(() => {
    if (
      formData.amount &&
      selectedMembers.size > 0 &&
      splitType === SPLIT_TYPES.EQUALLY
    ) {
      const amount = parseFloat(formData.amount);
      if (!isNaN(amount)) {
        updateSplitAmounts(amount);
      }
    }
  }, [formData.amount, selectedMembers, splitType]);

  const updateSplitAmounts = (totalAmount: number) => {
    const selectedIds = Array.from(selectedMembers);

    const perPerson = selectedIds.length > 0 ? totalAmount / selectedIds.length : 0;
    const updatedSplitDetails = formData.split_details.map((split) =>
      selectedMembers.has(split.person._id)
        ? { ...split, share: perPerson }
        : { ...split, share: 0 }
    );
    setFormData((prev) => ({ ...prev, split_details: updatedSplitDetails }));
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));

    if (errors[field]) {
      setErrors((prev) => ({
        ...prev,
        [field]: "",
      }));
    }
  };

  const handleMemberSelection = (memberId: string) => {
    if (mode === "edit") return;

    const newSelectedMembers = new Set(selectedMembers);
    if (newSelectedMembers.has(memberId)) {
      if (newSelectedMembers.size > 1) {
        newSelectedMembers.delete(memberId);
      }
    } else {
      newSelectedMembers.add(memberId);
    }
    setSelectedMembers(newSelectedMembers);
  };

  const handleSplitAmountChange = (memberId: string, value: string) => {
    const newAmount = parseFloat(value) || 0;
    const updatedSplits = formData.split_details.map((split) =>
      split.person._id === memberId
        ? { ...split, share: newAmount }
        : split
    );
    setFormData((prev) => ({ ...prev, split_details: updatedSplits }));
  };

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};

    if (!formData.amount || parseFloat(formData.amount) <= 0) {
      newErrors.amount = "Amount must be greater than 0";
    }
    if (!formData.description.trim()) {
      newErrors.description = "Description is required";
    }
    if (splitType === SPLIT_TYPES.EXACT_AMOUNTS) {
      const totalSplit = formData.split_details
        .filter((split) => selectedMembers.has(split.person._id))
        .reduce((sum, split) => sum + split.share, 0);
      const totalAmount = parseFloat(formData.amount) || 0;
      if (totalSplit > totalAmount) {
        newErrors.split = "Split amounts cannot exceed the total amount";
      } else if (Math.abs(totalSplit - totalAmount) > 0.01) {
        newErrors.split = "Split amounts must equal the total amount";
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validateForm()) {
      const expenseData = {
        ...(mode === "edit" && expense && { _id: expense._id }),
        amount: parseFloat(formData.amount),
        description: formData.description,
        paid_by: formData.paid_by,
        split_details: formData.split_details
          .filter((split) => selectedMembers.has(split.person._id))
          .map((split) => ({
            id: split.person._id,
            share: split.share,
          })),
      };

      if (mode === "add") {
        await addExpenseToGroup(group._id, expenseData);
        window.location.reload();
      } else {
        expenseData.currentUserId = user?.id;
        await updateExpenseInGroup(group._id, expense._id, expenseData);
        window.location.reload();
      }

      handleClose();
    }
  };

  const handleClose = () => {
    if (mode === "add") resetForm();
    onClose();
  };

  const resetForm = () => {
    setFormData({
      amount: "",
      description: "",
      paid_by: user?.id || "",
      split_details: [],
    });
    setSelectedMembers(new Set());
    setErrors({});
    setSplitType(SPLIT_TYPES.EQUALLY);
  };

  useEffect(() => {
    if (!isOpen && mode === "add") resetForm();
    // eslint-disable-next-line
  }, [isOpen, mode]);

  const formatCurrency = (amount: number) => `₹${amount.toFixed(2)}`;
  const getTotalSplit = () =>
    formData.split_details
      .filter((split) => selectedMembers.has(split.person._id))
      .reduce((sum, split) => sum + split.share, 0);
  const getRemainingAmount = () => {
    const totalAmount = parseFloat(formData.amount) || 0;
    const totalSplit = getTotalSplit();
    return totalAmount - totalSplit;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={mode === "edit" ? "Edit expense" : "Add an expense"}
      maxWidth="md:max-w-[70%]"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Amount */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Amount
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">
              ₹
            </span>
            <input
              type="number"
              value={formData.amount}
              onChange={(e) => handleInputChange("amount", e.target.value)}
              className={`w-full pl-8 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                errors.amount ? "border-red-500" : "border-gray-300"
              }`}
              placeholder="0.00"
              step="0.01"
            />
          </div>
          {errors.amount && (
            <p className="text-red-500 text-xs mt-1">{errors.amount}</p>
          )}
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Description
          </label>
          <input
            type="text"
            value={formData.description}
            onChange={(e) => handleInputChange("description", e.target.value)}
            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
              errors.description ? "border-red-500" : "border-gray-300"
            }`}
            placeholder="Enter expense description"
          />
          {errors.description && (
            <p className="text-red-500 text-xs mt-1">{errors.description}</p>
          )}
        </div>

        {/* Paid by */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Paid by
          </label>
          <select
            value={formData.paid_by}
            onChange={(e) => handleInputChange("paid_by", e.target.value)}
            disabled={mode === "edit"}
            className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
              mode === "edit" ? "bg-gray-100 cursor-not-allowed" : ""
            }`}
          >
            {group.members.map((member) => (
              <option key={member._id} value={member._id}>
                {member.name} {member._id === user?.id ? "(You)" : ""}
              </option>
            ))}
          </select>
          {mode === "edit" && (
            <p className="text-xs text-gray-500 mt-1">
              Paid by cannot be changed when editing
            </p>
          )}
        </div>

        {/* Split */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-3">
            Split
          </label>

          <div className="flex bg-gray-100 rounded-lg p-1 mb-4">
            <button
              type="button"
              onClick={() => setSplitType(SPLIT_TYPES.EQUALLY)}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors ${
                splitType === SPLIT_TYPES.EQUALLY
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Equally
            </button>
            <button
              type="button"
              onClick={() => setSplitType(SPLIT_TYPES.EXACT_AMOUNTS)}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors ${
                splitType === SPLIT_TYPES.EXACT_AMOUNTS
                  ? "bg-white text-blue-600 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              By exact amounts
            </button>
          </div>

          {mode === "edit" && (
            <div className="mb-4 p-3 bg-blue-50 rounded-lg">
              <p className="text-sm text-blue-700">
                <strong>Edit Mode:</strong> You can modify the amount, description, split type, and individual share amounts.
                The payer and selected members cannot be changed.
              </p>
            </div>
          )}

          {/* List of members */}
          <div className="space-y-3 max-h-60 overflow-y-auto">
            {group.members.map((member) => {
              const isSelected = selectedMembers.has(member._id);
              const splitDetail =
                formData.split_details.find((s) => s.person._id === member._id) ||
                { person: member, share: 0 };
              
              return (
                <div
                  key={member._id}
                  className={`flex items-center gap-3 p-3 rounded-lg border-2 transition-all ${
                    isSelected
                      ? "border-blue-200 bg-blue-50"
                      : "border-gray-200 bg-gray-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleMemberSelection(member._id)}
                    disabled={mode === "edit"}
                    className={`w-4 h-4 text-blue-600 rounded focus:ring-blue-500 ${
                      mode === "edit" ? "cursor-not-allowed opacity-50" : ""
                    }`}
                  />
                  <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
                    <span className="text-blue-600 font-medium text-sm">
                      {member.name.charAt(0)}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">
                      {member.name} {member._id === user?.id ? "(You)" : ""}
                    </p>
                    <p className="text-sm text-gray-500">
                      {splitType === SPLIT_TYPES.EQUALLY && isSelected
                        ? `Share: ${formatCurrency(splitDetail.share)}`
                        : splitType === SPLIT_TYPES.EXACT_AMOUNTS && isSelected
                        ? formatCurrency(splitDetail.share)
                        : ""}
                    </p>
                  </div>
                  {isSelected && splitType !== SPLIT_TYPES.EQUALLY && (
                    <div className="w-24">
                      <input
                        type="number"
                        value={splitDetail.share}
                        onChange={(e) =>
                          handleSplitAmountChange(member._id, e.target.value)
                        }
                        className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        step="0.01"
                        min="0"
                        max={parseFloat(formData.amount) || 0}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {errors.split && (
            <p className="text-red-500 text-xs mt-2">{errors.split}</p>
          )}
          {formData.amount && (
            <div className="mt-3 p-3 bg-gray-50 rounded-lg">
              <div className="flex justify-between text-sm mb-1">
                <span>
                  Total: {formatCurrency(parseFloat(formData.amount) || 0)}
                </span>
                <span>Split: {formatCurrency(getTotalSplit())}</span>
              </div>
              {splitType === SPLIT_TYPES.EXACT_AMOUNTS && (
                <div className="flex justify-between text-xs">
                  <span
                    className={`${
                      getRemainingAmount() > 0
                        ? "text-orange-600"
                        : getRemainingAmount() < 0
                        ? "text-red-600"
                        : "text-green-600"
                    }`}
                  >
                    Remaining: {formatCurrency(getRemainingAmount())}
                  </span>
                  {getRemainingAmount() !== 0 && (
                    <span className="text-gray-500">
                      {getRemainingAmount() > 0
                        ? "Under-allocated"
                        : "Over-allocated"}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Buttons */}
        <div className="flex gap-3 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={handleClose}
            className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 active:bg-blue-700 transition-colors font-medium"
          >
            {mode === "edit" ? "Update" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
