
import React, { useState, useMemo } from 'react';
import { useUsers, useAdminUpdateUser } from '../hooks/useSupabase';
import { User, UserRole } from '../types';
import { useLanguage } from '../i18n/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { SearchIcon, EditIcon, CheckCircleIcon, XCircleIcon, ClockIcon, UserCircleIcon } from './Icons';

const UsersManagement: React.FC = () => {
    const { data: users = [], isLoading } = useUsers();
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const updateUserMutation = useAdminUpdateUser();

    const [searchQuery, setSearchQuery] = useState('');
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    // Filter Users
    const filteredUsers = useMemo(() => {
        return users.filter(u => 
            u.username.toLowerCase().includes(searchQuery.toLowerCase()) || 
            (u.email && u.email.toLowerCase().includes(searchQuery.toLowerCase()))
        );
    }, [users, searchQuery]);

    const handleEditUser = (user: User) => {
        setEditingUser(user);
    };

    const handleSaveUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingUser) return;

        setIsSaving(true);
        try {
            await updateUserMutation.mutateAsync(editingUser);
            showNotification('تم تحديث بيانات المستخدم بنجاح', 'success');
            setEditingUser(null);
        } catch (error: any) {
            showNotification('فشل التحديث: ' + (error.message || 'خطأ غير معروف'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const isSubscriptionActive = (user: User) => {
        if (!user.subscriptionEndDate) return false;
        return new Date(user.subscriptionEndDate) > new Date();
    };

    if (isLoading) return <div className="text-center p-10">{t('loading')}</div>;

    return (
        <div className="space-y-6 animate-fade-in-up">
            <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <UserCircleIcon className="w-8 h-8 text-indigo-600"/>
                    إدارة المستخدمين
                </h2>
                <span className="bg-indigo-50 text-indigo-700 px-4 py-1.5 rounded-full font-bold text-sm">
                    {users.length} مستخدم
                </span>
            </div>

            {/* Search */}
            <div className="relative group">
                <input 
                    type="text" 
                    placeholder="بحث باسم المستخدم..." 
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition shadow-sm"
                />
                <SearchIcon className="absolute left-3 top-3.5 w-5 h-5 text-slate-400" />
            </div>

            {/* Users Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-right text-sm">
                        <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                            <tr>
                                <th className="p-4">اسم المستخدم</th>
                                <th className="p-4">الدور (Role)</th>
                                <th className="p-4">الاشتراك</th>
                                <th className="p-4">تاريخ الانتهاء</th>
                                <th className="p-4 text-center">إجراءات</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredUsers.map(user => {
                                const isActive = isSubscriptionActive(user);
                                return (
                                    <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                                        <td className="p-4 font-bold text-slate-800 flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-bold text-xs">
                                                {user.username.charAt(0).toUpperCase()}
                                            </div>
                                            {user.username}
                                        </td>
                                        <td className="p-4">
                                            <span className={`px-2 py-1 rounded text-xs font-bold ${
                                                user.role === UserRole.SUPER_ADMIN ? 'bg-purple-100 text-purple-700' :
                                                user.role === UserRole.PREMIUM_ADMIN ? 'bg-amber-100 text-amber-700' :
                                                'bg-slate-100 text-slate-600'
                                            }`}>
                                                {user.role}
                                            </span>
                                        </td>
                                        <td className="p-4">
                                            {user.role === UserRole.SUPER_ADMIN ? (
                                                <span className="text-purple-600 font-bold text-xs">دائم</span>
                                            ) : isActive ? (
                                                <span className="flex items-center gap-1 text-green-600 text-xs font-bold bg-green-50 px-2 py-1 rounded-full w-fit">
                                                    <CheckCircleIcon className="w-3 h-3"/> نشط
                                                </span>
                                            ) : (
                                                <span className="flex items-center gap-1 text-red-600 text-xs font-bold bg-red-50 px-2 py-1 rounded-full w-fit">
                                                    <XCircleIcon className="w-3 h-3"/> منتهي
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-4 font-mono text-slate-500 text-xs">
                                            {user.subscriptionEndDate ? new Date(user.subscriptionEndDate).toLocaleDateString() : '-'}
                                        </td>
                                        <td className="p-4 text-center">
                                            <button 
                                                onClick={() => handleEditUser(user)} 
                                                className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                                                title="تعديل"
                                            >
                                                <EditIcon className="w-4 h-4"/>
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {filteredUsers.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-slate-400">لا يوجد مستخدمين</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Edit Modal */}
            {editingUser && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 animate-fade-in-up">
                        <h3 className="text-xl font-bold mb-4 text-slate-900">تعديل المستخدم: {editingUser.username}</h3>
                        
                        <form onSubmit={handleSaveUser} className="space-y-4">
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">الدور (Role)</label>
                                <select 
                                    value={editingUser.role} 
                                    onChange={e => setEditingUser({...editingUser, role: e.target.value as any})}
                                    className="w-full p-3 border border-slate-300 rounded-xl"
                                >
                                    <option value="REGULAR_ADMIN">REGULAR_ADMIN</option>
                                    <option value="PREMIUM_ADMIN">PREMIUM_ADMIN</option>
                                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-1">بداية الاشتراك</label>
                                    <input 
                                        type="date" 
                                        value={editingUser.subscriptionStartDate ? new Date(editingUser.subscriptionStartDate).toISOString().split('T')[0] : ''}
                                        onChange={e => setEditingUser({...editingUser, subscriptionStartDate: new Date(e.target.value).toISOString()})}
                                        className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-1">نهاية الاشتراك</label>
                                    <input 
                                        type="date" 
                                        value={editingUser.subscriptionEndDate ? new Date(editingUser.subscriptionEndDate).toISOString().split('T')[0] : ''}
                                        onChange={e => setEditingUser({...editingUser, subscriptionEndDate: new Date(e.target.value).toISOString()})}
                                        className="w-full p-3 border border-slate-300 rounded-xl text-sm"
                                    />
                                </div>
                            </div>

                            <div className="flex gap-3 pt-4">
                                <button 
                                    type="button" 
                                    onClick={() => setEditingUser(null)} 
                                    className="flex-1 py-3 border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-50"
                                >
                                    إلغاء
                                </button>
                                <button 
                                    type="submit" 
                                    disabled={isSaving}
                                    className="flex-1 py-3 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    {isSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default UsersManagement;
