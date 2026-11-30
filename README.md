# Splitr - Expense Splitting Application

A modern expense splitting application built with React, TypeScript, and Vite. Split bills and track expenses with friends, roommates, or travel groups with ease.

## 🚀 Tech Stack

- **React 18** - Modern React with hooks and concurrent features
- **TypeScript** - Type safety and enhanced developer experience
- **Vite** - Lightning-fast build tool and dev server
- **Zustand** - Lightweight state management with persistence
- **React Router** - Client-side routing
- **Tailwind CSS** - Utility-first CSS framework
- **React Icons** - Icon library (FaUsers, MdGroup, etc.)

## 📁 Project Structure

```
src/
├── api/                    # API calls and endpoints
│   └── group.ts           # Group-related API calls
├── assets/                 # Static assets
│   └── bgHero.png         # Hero background image
├── components/            # Reusable UI components
│   ├── cards/            # Card components
│   │   ├── GroupCard.tsx # Individual group display card
│   │   ├── GroupCardSkeleton.tsx # Loading skeleton
│   │   ├── EmptyGroupsState.tsx # Empty state component
│   │   └── index.ts      # Card components exports
│   ├── header.tsx        # Navigation header
│   └── ui/               # Base UI components
├── pages/                # Page components
│   ├── dashboard.tsx     # Main dashboard with groups
│   ├── home.tsx         # Landing page
│   └── ...
├── utils/                # Utilities and stores
│   └── store.ts         # Zustand stores (User, Group)
├── App.tsx              # Main app component with routing
└── main.tsx             # Application entry point
```

## 🛠️ Core Features

### Expense Splitting
- **Group Management** - Create and manage expense groups
- **Member Tracking** - Add/remove group members
- **Category Organization** - Organize expenses by categories:
  - Travel & Trip expenses
  - Rent & Housing costs
  - Food & Restaurant bills
  - Shopping & Entertainment
  - Utilities & Office expenses

### State Management (Zustand)
- **Persistent User Authentication** - Login state preserved across sessions
- **Group Data Management** - Real-time group updates with localStorage persistence
- **Type-Safe Store Operations** - Full TypeScript support for all store actions

### User Interface
- **Responsive Design** - Mobile-first approach with Tailwind CSS
- **Loading States** - Skeleton components for better UX
- **Empty States** - Helpful guidance for new users
- **Modern Icons** - React Icons integration

## 🏃‍♂️ Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn package manager

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/prince-2003/splitwise-fe.git
   cd DevDynamics-fe
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start development server**
   ```bash
   npm run dev
   ```

4. **Build for production**
   ```bash
   npm run build
   ```

## 📝 Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server with HMR |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build locally |
| `npm run lint` | Run ESLint for code quality |

## 🏗️ Application Architecture

### Store Management (Zustand with Persistence)

**User Store**
```typescript
interface UserStore {
  user: User | null;
  setUser: (user: User) => void;
  clearUser: () => void;
}

// Usage
const { user, setUser, clearUser } = UseUserStore();
```

**Group Store**
```typescript
interface GroupStore {
  groups: Group[];
  setGroups: (groups: Group[]) => void;
  addGroup: (group: Group) => void;
  updateGroup: (groupId: string, updatedGroup: Partial<Group>) => void;
  removeGroup: (groupId: string) => void;
  clearGroups: () => void;
}

// Usage
const { groups, setGroups, addGroup } = UseGroupStore();
```

### API Layer Architecture
```typescript
// Centralized API calls with error handling
export const getGroups = async (userId: string) => {
  try {
    const response = await fetch(`/api/groups/${userId}`);
    return response;
  } catch (error) {
    console.error('Failed to fetch groups:', error);
    throw error;
  }
};
```

### Component Architecture

**Reusable Card Components**
- `GroupCard` - Displays group information with click handling
- `GroupCardSkeleton` - Loading state placeholder
- `EmptyGroupsState` - Onboarding for new users

**Page Components**
- `Dashboard` - Main app interface with group overview
- `Home` - Landing page with hero section

## 🔧 Technical Configuration

### Module Aliases Setup
Clean import paths using TypeScript path mapping:

```typescript
// tsconfig.app.json & tsconfig.node.json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  }
}

// vite.config.ts
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  }
})

// Usage in components
import { GroupCard } from '@/components/cards';
import { UseUserStore } from '@/utils/store';
```

### TypeScript Configuration
- **Strict Mode** - Enhanced type safety
- **Path Mapping** - Clean import aliases
- **Modern ES Targets** - ES2022/ES2023 support
- **JSX** - React JSX transform


### Component Styling Patterns
- **Mobile-First** responsive breakpoints
- **Consistent Spacing** using Tailwind utilities
- **Loading States** with pulse animations
- **Interactive Elements** with hover/focus states

## 📱 Application Flow

### User Journey
1. **Landing Page** (`/`) - Hero section with app introduction
2. **Authentication** - User login/registration flow
3. **Dashboard** (`/dashboard`) - Group overview and management
4. **Group Details** (`/group/:id`) - Individual group expense tracking

### State Persistence
- **User Session** - Maintained across browser sessions
- **Group Data** - Cached locally for offline functionality
- **Navigation State** - React Router handles client-side routing

### Loading & Error States
```typescript
// Dashboard implementation example
const [isLoading, setIsLoading] = useState(true);

// Loading skeleton while fetching data
if (isLoading) {
  return (
    <div className="flex items-center justify-center p-4 sm:p-6">
      {[...Array(3)].map((_, index) => (
        <GroupCardSkeleton key={index} />
      ))}
    </div>
  );
}

// Empty state for new users
{groups.length === 0 ? (
  <EmptyGroupsState />
) : (
  <GroupsList groups={groups} />
)}
```

## 🚀 Deployment

### Build Process
```bash
npm run build
# Generates optimized files in dist/
```

### Environment Configuration
```env
# .env file
VITE_API_BASE_URL=https://your-api-endpoint.com
VITE_APP_NAME=Splitr
```

## 🔍 Development Guidelines

### Code Organization
- **Feature-based** component organization
- **Consistent naming** conventions
- **Type definitions** co-located with components
- **API calls** centralized in dedicated files

### Best Practices Implemented
- **TypeScript strict mode** for type safety
- **Responsive design** mobile-first approach
- **Error boundaries** for graceful error handling
- **Loading states** for better user experience
- **Accessibility** considerations in component design


---

**Splitr** - Making expense splitting simple and transparent 💰✨