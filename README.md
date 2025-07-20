# DevDynamics Frontend

A modern React application built with TypeScript, Vite, and Zustand for state management. This project provides a clean, scalable architecture for building dynamic web applications.

## 🚀 Tech Stack

- **React 18** - Modern React with hooks and concurrent features
- **TypeScript** - Type safety and enhanced developer experience
- **Vite** - Lightning-fast build tool and dev server
- **Zustand** - Lightweight state management with persistence
- **React Router** - Client-side routing
- **Tailwind CSS** - Utility-first CSS framework
- **Lucide React** - Beautiful icon library

## 📁 Project Structure

```
src/
├── api/                    # API calls and endpoints
├── assets/                 # Static assets (images, fonts, etc.)
├── components/            # Reusable UI components
│   ├── cards/            # Card components (GroupCard, etc.)
│   ├── ui/               # Base UI components
│   └── ...
├── pages/                # Page components (Dashboard, Home, etc.)
├── utils/                # Utilities and stores
│   ├── store.ts         # Zustand stores (User, Group)
│   └── ...
└── App.tsx              # Main app component
```

## 🛠️ Features

### State Management
- **Zustand stores** with TypeScript support
- **Persistent storage** using localStorage
- **User authentication** state management
- **Group management** with CRUD operations

### Module Aliases
Configured path aliases for cleaner imports:
```typescript
// Instead of: import Component from '../../components/Component'
import Component from '@/components/Component'
```

### TypeScript Configuration
- **Strict type checking** enabled
- **Path mapping** configured for aliases
- **ESLint integration** for code quality
- **Module resolution** optimized for bundlers

## 🏃‍♂️ Getting Started

### Prerequisites
- Node.js 18+ 
- npm or yarn package manager

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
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

5. **Preview production build**
   ```bash
   npm run preview
   ```

## 📝 Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server with HMR |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build locally |
| `npm run lint` | Run ESLint for code quality |
| `npm run type-check` | Run TypeScript compiler check |

## 🏗️ Architecture

### Store Management (Zustand)

**User Store**
```typescript
interface UserStore {
  user: User | null;
  setUser: (user: User) => void;
  clearUser: () => void;
}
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
```

### API Layer
- Centralized API calls in the `api/` directory
- Type-safe response handling
- Error handling and loading states

### Component Architecture
- **Functional components** with hooks
- **TypeScript props** with strict typing
- **Responsive design** with Tailwind CSS
- **Reusable components** in dedicated directories

## 🔧 Configuration

### Vite Configuration
- **Path aliases** configured for `@/` → `src/`
- **Fast refresh** enabled for React
- **TypeScript** integration
- **Asset optimization**

### TypeScript Configuration
- **Strict mode** enabled
- **Path mapping** for module aliases
- **Modern ES targets** (ES2022)
- **JSX support** for React

### ESLint Configuration (Optional Enhancement)

For production applications, consider enabling type-aware lint rules:

```js
export default tseslint.config([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
])
```

## 🎨 Styling

### Tailwind CSS
- **Utility-first** approach
- **Responsive design** built-in
- **Custom configuration** in `tailwind.config.js`
- **Dark mode** support ready

### Component Styling Patterns
- **Conditional classes** with template literals
- **Responsive breakpoints** (sm, md, lg, xl)
- **State-based styling** (hover, focus, active)

## 📱 Features in Detail

### Dashboard
- **Group overview** with loading states
- **Empty state handling** for new users
- **Responsive grid layout**
- **Click navigation** to group details

### User Management
- **Persistent authentication** state
- **Automatic session restoration**
- **Secure logout** functionality

### Group Management
- **CRUD operations** for groups
- **Member management**
- **Category-based organization**
- **Real-time updates**

## 🚀 Deployment

### Build Process
```bash
npm run build
```
Generates optimized production files in the `dist/` directory.

### Environment Variables
Create a `.env` file for environment-specific configuration:
```env
VITE_API_BASE_URL=https://your-api-url.com
VITE_APP_NAME=DevDynamics
```

## 🤝 Contributing

1. **Fork the repository**
2. **Create a feature branch** (`git checkout -b feature/AmazingFeature`)
3. **Commit changes** (`git commit -m 'Add some AmazingFeature'`)
4. **Push to branch** (`git push origin feature/AmazingFeature`)
5. **Open a Pull Request**

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🛟 Support

For support and questions:
- Create an [issue](issues) on GitHub
- Check the [documentation](docs)
- Review existing [discussions](discussions)

---

Built with ❤️ using modern