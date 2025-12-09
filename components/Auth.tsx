
import React, { createContext, useState, useContext, ReactNode, useEffect, useMemo, useRef, useCallback } from 'react';
import { supabase } from '../services/supabaseClient';
import { User, GeneralSettings } from '../types';
import { useQueryClient } from '@tanstack/react-query';

// Helper functions
export function toCamel(o: any): any {
    if (o === null || o === undefined) return o;
    if (Array.isArray(o)) return o.map(toCamel);
    if (typeof o === 'object') {
        const n: any = {};
        Object.keys(o).forEach((k) => {
            const camelK = k.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
            n[camelK] = toCamel(o[k]);
        });
        return n;
    }
    return o;
}

export const getFriendlyErrorMessage = (error: any): string => {
    if (!error) return 'حدث خطأ غير معروف';
    const msg = (error.message || error.toString()).toLowerCase();
    
    if (msg.includes('failed to fetch') || msg.includes('network request failed')) return 'فشل الاتصال بالخادم. تحقق من الإنترنت.';
    if (msg.includes('row-level security')) return 'ليس لديك صلاحية للقيام بهذا الإجراء.';
    if (msg.includes('unique constraint')) return 'هذه البيانات موجودة مسبقاً.';
    
    return msg; 
};

export const uploadFile = async (file: File, path: string, onProgress?: (p: number) => void, bucket = 'images'): Promise<string> => {
    const timestamp = Date.now();
    const cleanName = file.name.replace(/[^a-zA-Z0-9.]/g, '_');
    const fileName = `${path}${timestamp}_${cleanName}`;
    
    if (onProgress) onProgress(10);
    const { error } = await supabase.storage.from(bucket).upload(fileName, file, { cacheControl: '3600', upsert: false });
    if (error) throw error;
    if (onProgress) onProgress(100);
    
    const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(fileName);
    return publicUrl;
};

export const deleteFileByUrl = async (url: string) => {
    if (!url) return;
    try {
        const urlObj = new URL(url);
        const pathParts = urlObj.pathname.split('/');
        const bucketIndex = pathParts.findIndex(p => p === 'public');
        if (bucketIndex === -1 || bucketIndex + 2 >= pathParts.length) return;
        const bucket = pathParts[bucketIndex + 1];
        const filePath = pathParts.slice(bucketIndex + 2).join('/');
        await supabase.storage.from(bucket).remove([filePath]);
    } catch (e) { console.error("Error deleting file", e); }
};

interface AuthContextType {
    user: User | null;
    login: (email: string, pass: string) => Promise<{ status: 'SUCCESS' | 'ERROR', message?: string }>;
    logout: () => Promise<void>;
    loading: boolean;
    isAdmin: boolean;
    isSuperAdmin: boolean;
}

interface DbContextType {
    generalSettings: GeneralSettings;
    saveDoc: (tableName: string, data: any) => Promise<any>;
    deleteDoc: (tableName: string, id: string) => Promise<void>;
    loading: boolean;
    funnels: any[]; salesFunnels: any[]; offerFunnels: any[]; leads: any[]; 
    dashboardStats: any; offerParticipants: any[]; notifications: any[];
    fetchStats: () => void; fetchOfferParticipants: () => void;
    markNotificationsAsRead: (ids: string[]) => Promise<void>;
    updateCurrentUser: (data: Partial<User>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);
const DbContext = createContext<DbContextType | null>(null);

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used within an AuthProvider');
    return context;
};

export const useDb = () => {
    const context = useContext(DbContext);
    return context || { 
        loading: false, funnels: [], salesFunnels: [], offerFunnels: [], leads: [], 
        dashboardStats: { totalLeads: 0, totalOrders: 0, totalSalesValue: 0, totalOfferParticipants: 0 },
        generalSettings: {}, offerParticipants: [], notifications: [],
        saveDoc: async () => {}, deleteDoc: async () => {}, fetchStats: () => {}, 
        fetchOfferParticipants: () => {}, markNotificationsAsRead: async () => {},
        updateCurrentUser: async () => {}
    };
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true); 
    const [generalSettings, setGeneralSettings] = useState<GeneralSettings>({});
    const queryClient = useQueryClient();
    
    const mountedRef = useRef(false);
    const timeoutRef = useRef<any>(null); 
    const isFirstLoad = useRef(true); // Track initial load only

    // Initialize General Settings
    useEffect(() => {
        supabase.from('general_settings').select('*').maybeSingle()
            .then(({ data }) => { if (data) setGeneralSettings(toCamel(data)); });
    }, []);

    const fetchProfile = useCallback(async (userId: string) => {
        try {
            const { data: profile, error } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', userId)
                .maybeSingle();
            
            if (profile && mountedRef.current) {
                // Only update if data actually changed to prevent re-renders
                setUser(prev => {
                    if (prev && JSON.stringify(prev) === JSON.stringify(toCamel(profile))) return prev;
                    return toCamel(profile);
                });
            }
            return profile;
        } catch (e) {
            console.error("Profile fetch error:", e);
            return null;
        }
    }, []);

    const finishLoading = useCallback(() => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
        }
        if (mountedRef.current) setLoading(false);
    }, []);

    // Robust Auth Initialization Logic
    useEffect(() => {
        mountedRef.current = true;

        // Safety timeout ONLY for the very first load to unblock UI
        if (isFirstLoad.current) {
            timeoutRef.current = setTimeout(() => {
                if (loading && mountedRef.current) {
                    console.warn("Auth safety timeout. Forcing UI.");
                    finishLoading();
                }
            }, 6000); 
            isFirstLoad.current = false;
        }

        const initializeAuth = async () => {
            try {
                // 1. Check current session
                const { data: { session }, error } = await supabase.auth.getSession();
                
                if (session?.user && mountedRef.current) {
                    await fetchProfile(session.user.id);
                }
            } catch (e) {
                console.error("Auth Init Exception:", e);
            } finally {
                finishLoading();
            }
        };

        initializeAuth();

        // 2. Set up listener
        const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mountedRef.current) return;
            
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
                if (session?.user) {
                    // Check if we need to fetch profile (if user is null or ID mismatch)
                    // We DO NOT pass a callback to setUser here to avoid side effects
                    await fetchProfile(session.user.id);
                }
                finishLoading();
            } else if (event === 'SIGNED_OUT') {
                if (mountedRef.current) {
                    setUser(null);
                    queryClient.clear();
                    finishLoading();
                }
            }
        });

        return () => {
            mountedRef.current = false;
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            authListener.subscription.unsubscribe();
        };
    }, [queryClient, fetchProfile, finishLoading]); // Removed 'loading' dependency to avoid loop

    const login = async (email: string, pass: string) => {
        try {
            const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
            if (error) return { status: 'ERROR' as const, message: error.message };
            
            // Explicitly fetch profile immediately
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                 await fetchProfile(session.user.id);
            }
            
            return { status: 'SUCCESS' as const };
        } catch (e: any) {
            return { status: 'ERROR' as const, message: e.message || 'Unknown error' };
        }
    };

    const logout = async () => {
        await supabase.auth.signOut();
        setUser(null);
        queryClient.clear();
    };

    const saveDoc = async (tableName: string, data: any) => {
        const mapping: Record<string, string> = {
            'funnels': 'funnels', 'leads': 'leads', 'orders': 'orders', 
            'salesFunnels': 'sales_funnels', 'offerFunnels': 'offer_funnels',
            'generalSettings': 'general_settings', 'adAccounts': 'ad_accounts',
            'monitoredPosts': 'monitored_posts', 'pageCustomizationSettings': 'page_customization_settings',
            'notifications': 'notifications', 'botSettings': 'bot_settings',
            'homePageSettings': 'home_page_settings', 'homePageBotSettings': 'home_page_bot_settings',
            'loginPageSettings': 'login_page_settings', 'integrationSettings': 'integration_settings'
        };
        const table = mapping[tableName] || tableName;
        const payload = { ...data };
        if (!payload.id) delete payload.id;
        
        const snakePayload: any = {};
        Object.keys(payload).forEach(key => {
            const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
            snakePayload[snakeKey] = payload[key];
        });

        const { data: res, error } = await supabase.from(table).upsert(snakePayload).select().single();
        if (error) throw error;

        // Invalidate queries in background
        const queryKey = tableName;
        queryClient.invalidateQueries({ queryKey: [queryKey] });
        
        if (['leads', 'orders', 'offerFunnels', 'salesFunnels', 'funnels'].includes(tableName)) {
            queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
        }

        return toCamel(res);
    };

    const deleteDoc = async (tableName: string, id: string) => {
        const mapping: Record<string, string> = {
            'funnels': 'funnels', 'salesFunnels': 'sales_funnels', 'offerFunnels': 'offer_funnels',
            'adAccounts': 'ad_accounts', 'monitoredPosts': 'monitored_posts', 'orders': 'orders'
        };
        const table = mapping[tableName] || tableName;
        
        const { error } = await supabase.from(table).delete().eq('id', id);
        if (error) throw error;

        const queryKey = tableName;
        queryClient.invalidateQueries({ queryKey: [queryKey] });
        queryClient.invalidateQueries({ queryKey: ['dashboardStats'] });
    };

    const markNotificationsAsRead = async (ids: string[]) => {
        if(ids.length === 0) return;
        await supabase.from('notifications').update({ is_read: true }).in('id', ids);
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };

    const updateCurrentUser = async (data: Partial<User>) => {
        if(!user) return;
        
        const snakeData: any = {};
        Object.keys(data).forEach(key => {
             const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
             snakeData[snakeKey] = (data as any)[key];
        });

        const { error } = await supabase.from('profiles').update(snakeData).eq('id', user.id);
        if(!error) {
             setUser(prev => prev ? ({...prev, ...data}) : null);
        }
    };

    const authContextValue = useMemo(() => ({
        user, login, logout, loading,
        isAdmin: user?.role === 'SUPER_ADMIN' || user?.role === 'PREMIUM_ADMIN',
        isSuperAdmin: user?.role === 'SUPER_ADMIN'
    }), [user, loading]);

    const dbContextValue = useMemo(() => ({
        generalSettings, saveDoc, deleteDoc, loading: false,
        funnels: [], salesFunnels: [], offerFunnels: [], leads: [], 
        dashboardStats: { totalLeads: 0, totalOrders: 0, totalSalesValue: 0, totalOfferParticipants: 0 },
        offerParticipants: [], notifications: [],
        fetchStats: () => {}, fetchOfferParticipants: () => {}, markNotificationsAsRead,
        updateCurrentUser
    }), [generalSettings]);

    return (
        <AuthContext.Provider value={authContextValue}>
            <DbContext.Provider value={dbContextValue}>
                {children}
            </DbContext.Provider>
        </AuthContext.Provider>
    );
};
