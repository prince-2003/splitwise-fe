import React from 'react';


interface ButtonProps {
    text: string;
    // eslint-disable-next-line
    onClick: (e?: any) => void;
    icon?: React.ReactNode;
    showIcon?: boolean;
}

const Button: React.FC<ButtonProps> = ({ text, onClick, icon, showIcon = true }) => {
    return (
        <button 
            onClick={onClick}
            className="bg-[#DBE8F2] flex gap-1 items-center shadow-md text-black px-6 py-2 rounded-xl hover:bg-[#1A1D23] hover:text-white transition-colors"
        >
            {showIcon && icon}
            {text}
        </button>
    );
};

export default Button;