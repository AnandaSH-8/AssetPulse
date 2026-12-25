import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { Save, Plus, Wallet, TrendingUp, BarChart3 } from 'lucide-react'
import { GlassCard } from '@/components/ui/glass-card';
import { NeomorphInput } from '@/components/ui/neomorph-input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { financialAPI } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { useDemoReadOnly } from '@/lib/demo-user';
import BulkTemplateCard from '@/components/BulkTemplateCard';
import { HelpCircle } from 'lucide-react';
import { GuidedTour, useFirstTimeGuide, type TourStep } from '@/components/GuidedTour';

const tourSteps: TourStep[] = [
  { target: 'ap-title', title: 'Name your asset', body: 'Pick a title you used before, or choose "Custom" to type a new one like "HDFC Savings".' },
  { target: 'ap-category', title: 'Choose a category', body: 'Bank Account and Cash in Hand only need a cash balance. Investments like Stocks, Mutual Funds and Gold ask for invested and current value.' },
  { target: 'ap-amounts', title: 'Enter the amounts', body: 'Fill in what you invested and what it is worth today. Profit or loss is worked out for you.' },
  { target: 'ap-period', title: 'Pick the month', body: 'Each entry is a monthly snapshot. It defaults to this month — add one every month to see your growth.' },
  { target: 'ap-preview', title: 'Check the preview', body: 'See the totals for this entry update live before you save.' },
  { target: 'ap-save', title: 'Save it', body: 'Click to save. Your amounts are encrypted before they are stored.' },
  { target: 'ap-bulk', title: 'Have many entries?', body: 'Download the Excel template, fill it in, and upload it to add everything at once.' },
];

const categories = [
  'Bank Account',
  'Mutual Fund',
  'Recurring Deposit',
  'Provident Fund',
  'Stocks',
  'Crypto Currency',
  'Cash in Hand',
  'Gold',
  'Other',
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const EDIT_CACHE_KEY = 'assetpulse:add-particulars:edit';

export default function AddParticulars() {
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isReadOnly = useDemoReadOnly();
  const tour = useFirstTimeGuide('add-particulars', user?.id);

  const currentMonth = MONTHS[new Date().getMonth()];

  const currentYear = new Date().getFullYear()
  const YEARS = Array.from({ length: 5 }, (_, i) => currentYear - i)

  /**
   * The auth provider can flip `loading` right after navigation, which unmounts and
   * remounts this screen and used to wipe the pre-filled edit values. We cache the
   * navigation payload against the current location key so a remount of the SAME
   * navigation restores it, while a fresh visit from the sidebar starts empty.
   */
  const editData = useMemo(() => {
    const fromState = (location.state as { editData?: any } | null)?.editData;
    if (fromState) {
      try {
        sessionStorage.setItem(
          EDIT_CACHE_KEY,
          JSON.stringify({ key: location.key, data: fromState }),
        );
      } catch {
        /* storage unavailable — in-memory state still works */
      }
      return fromState;
    }
    try {
      const cached = sessionStorage.getItem(EDIT_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.key === location.key) return parsed.data;
        sessionStorage.removeItem(EDIT_CACHE_KEY);
      }
    } catch {
      /* ignore malformed cache */
    }
    return null;
  }, [location.state, location.key]);

  const isEditMode = !!editData;

  const buildInitialForm = (source: any) => ({
    title: source?.title || '',
    category: source?.category || '',
    actualCash: source ? (source.cash?.toString() ?? '0') : '',
    investedCash: source ? (source.investment?.toString() ?? '0') : '',
    currentValue: source ? (source.currentValue?.toString() ?? '0') : '',
    month: source?.month || currentMonth,
    year: source?.year?.toString() || currentYear.toString(),
  });

  // Lazy init so the pre-filled values are present on the very first render
  const [formData, setFormData] = useState(() => buildInitialForm(editData));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedTitles, setSavedTitles] = useState<string[]>([]);

  const [isCustom, setIsCustom] = useState(false);

  // Fetch saved titles
  useEffect(() => {
    const fetchTitles = async () => {
      try {
        const response = await financialAPI.getTitles();
        setSavedTitles(response.data || []);
      } catch (error) {
        // Silent: titles are a convenience list
      }
    };
    fetchTitles();
  }, []);

  // Keep the form in sync if a new edit payload arrives while mounted
  useEffect(() => {
    if (editData) setFormData(buildInitialForm(editData));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editData]);


  const handleInputChange = (field: string, value: string) => {
    const newData = { ...formData, [field]: value }

    // Handle category change - reset appropriate fields
    if (field === 'category') {
      if (cashOnlyCategories.has(value)) {
        // Switching to cash-only category
        newData.investedCash = '0'
        newData.currentValue = newData.actualCash || '0'
      } else {
        // Switching to investment category
        newData.actualCash = '0'
      }
    }

    // Auto-sync current value with actual cash for cash-only categories
    if (field === 'actualCash' && cashOnlyCategories.has(formData.category)) {
      newData.currentValue = value
      newData.investedCash = '0'
    }

    setFormData(newData)
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }))
    }
  }

  const validateForm = () => {
    const newErrors: Record<string, string> = {}
    const isCashOnly = cashOnlyCategories.has(formData.category)

    if (!formData.title.trim()) {
      newErrors.title = 'Title is required'
    }
    if (!formData.category) {
      newErrors.category = 'Category is required'
    }

    // For cash-only categories, only validate actual cash
    if (isCashOnly) {
      if (!formData.actualCash || isNaN(Number(formData.actualCash))) {
        newErrors.actualCash = 'Valid actual cash amount is required'
      }
    } else {
      // For investment categories, validate invested cash and current value
      if (!formData.investedCash || isNaN(Number(formData.investedCash))) {
        newErrors.investedCash = 'Valid invested cash amount is required'
      }
      if (!formData.currentValue || isNaN(Number(formData.currentValue))) {
        newErrors.currentValue = 'Valid current value is required'
      }
    }

    if (!formData.month) {
      newErrors.month = 'Month is required'
    }
    if (!formData.year) {
      newErrors.year = 'Year is required'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (isReadOnly) {
      toast({
        title: 'Read-only demo account',
        description: 'Sign in with your own account to add or edit entries.',
        variant: 'destructive',
      })
      return
    }



    if (!validateForm()) {
      toast({
        title: 'Validation Error',
        description: 'Please fill in all required fields correctly.',
        variant: 'destructive',
      })
      return
    }

    if (!user) {
      toast({
        title: 'Authentication Required',
        description: 'Please log in to add financial particulars.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmitting(true)

    try {
      const isCashOnly = cashOnlyCategories.has(formData.category)
      const cashAmount = isCashOnly ? Number(formData.actualCash) : 0
      const investmentAmount = isCashOnly ? 0 : Number(formData.investedCash)
      const currentValue = isCashOnly
        ? Number(formData.actualCash)
        : Number(formData.currentValue)
      const totalAmount = cashAmount + investmentAmount

      // Calculate month_number from month name
      const monthNumber = MONTHS.indexOf(formData.month) + 1

      if (isEditMode && editData?.id) {
        // Update existing record
        await financialAPI.update(editData.id, {
          category: formData.category,
          description: formData.title,
          amount: totalAmount,
          cash: cashAmount,
          investment: investmentAmount,
          current_value: currentValue,
          month: formData.month,
          month_number: monthNumber,
          year: Number(formData.year),
        })

        toast({
          title: 'Success!',
          description: 'Financial particular has been updated successfully.',
        })

        // Navigate back to statistics
        try {
          sessionStorage.removeItem(EDIT_CACHE_KEY)
        } catch {
          /* ignore */
        }
        navigate('/statistics')
      } else {
        // Create new record
        await financialAPI.create({
          category: formData.category,
          description: formData.title,
          amount: totalAmount,
          cash: cashAmount,
          investment: investmentAmount,
          current_value: currentValue,
          month: formData.month,
          month_number: monthNumber,
          year: Number(formData.year),
        })

        if (!savedTitles.includes(formData.title))
          setSavedTitles([...savedTitles, formData.title])

        toast({
          title: 'Success!',
          description: 'Financial particular has been added successfully.',
        })

        // Reset form
        setFormData({
          title: '',
          category: '',
          actualCash: '',
          investedCash: '',
          currentValue: '',
          month: currentMonth,
          year: currentYear.toString(),
        })
      }
    } catch (error) {
      console.error('Error saving financial particular:', error)
      toast({
        title: 'Error',
        description:
          error instanceof Error
            ? error.message
            : 'Failed to save financial particular.',
        variant: 'destructive',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  }

  // Categories that only show Actual Cash
  const cashOnlyCategories = new Set([
    'Bank Account',
    'Cash in Hand',
    // 'Recurring Deposit',
    // 'Provident Fund',
  ])
  const isCashOnlyCategory = cashOnlyCategories.has(formData.category)

  const buttonText = isEditMode ? 'Update Particular' : 'Add Particular'

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-8">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-4xl font-bold mb-2 bg-gradient-primary bg-clip-text text-transparent">
              {isEditMode ? 'Edit' : 'Add'} Financial Particulars
            </h1>
            <p className="text-muted-foreground text-lg">
              {isEditMode
                ? 'Update your financial particular details'
                : 'Add new assets, investments, or financial entries to track your portfolio'}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={tour.show}>
            <HelpCircle className="h-4 w-4 mr-2" /> Take tour
          </Button>
        </div>
        <GuidedTour steps={tourSteps} open={tour.open} onClose={tour.close} />
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Form Section */}
        <motion.div
          className="lg:col-span-2"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
        >
          <GlassCard className="p-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              {isReadOnly && (
                <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning-foreground">
                  <p className="font-medium">Demo account — read-only</p>
                  <p className="text-muted-foreground mt-1">
                    You are signed in with the shared demo credentials. Fields are disabled.
                    Create your own account to add or edit financial particulars.
                  </p>
                </div>
              )}
              <fieldset disabled={isReadOnly} className="space-y-6 contents">
              <div className="flex items-center gap-3 mb-6">
                <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <Plus className="h-5 w-5 text-primary" />
                </div>
                <h2 className="text-2xl font-semibold">
                  {isEditMode ? 'Edit' : 'New'} Financial Entry
                </h2>
              </div>

              {/* Title Field - Dropdown + Input */}
              <div className="space-y-2" data-tour="ap-title">
                <label htmlFor="title" className="text-sm font-medium">
                  Title
                </label>
                <Select
                  value={formData.title}
                  onValueChange={value => {
                    console.log(value)
                    if (value === '__custom__') {
                      setIsCustom(true)
                      handleInputChange('title', '')
                    } else if (value.trim() && value !== '__custom__') {
                      setIsCustom(false)
                      handleInputChange('title', value)
                    }
                  }}
                >
                  <SelectTrigger
                    className={`h-12 rounded-xl shadow-neomorph bg-background ${errors.title ? 'border-destructive' : ''}`}
                  >
                    <SelectValue placeholder="Select or type a title">
                      {savedTitles.includes(formData.title)
                        ? formData.title
                        : 'Select or type a title'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="z-50 bg-background">
                    <SelectItem value="__custom__">
                      <span className="text-primary">+ Type Custom Title</span>
                    </SelectItem>
                    {savedTitles.map((title, index) => (
                      <SelectItem key={index + 1} value={title}>
                        {title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {(formData.title === '' ||
                  isCustom ||
                  !savedTitles.includes(formData.title)) && (
                  <NeomorphInput
                    id="title"
                    className="border border-gray-300"
                    value={formData.title}
                    onChange={e => handleInputChange('title', e.target.value)}
                    placeholder="e.g., HDFC Savings Account"
                    error={errors.title}
                  />
                )}
                {errors.title && (
                  <p className="text-xs text-destructive mt-1 ml-1">
                    {errors.title}
                  </p>
                )}
              </div>

              {/* Category Field */}
              <div data-tour="ap-category">
                <label className="block text-sm font-medium text-foreground mb-2">
                  Category
                </label>
                <Select
                  value={formData.category}
                  onValueChange={value => handleInputChange('category', value)}
                >
                  <SelectTrigger className="h-12 rounded-xl shadow-neomorph bg-background">
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map(category => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.category && (
                  <p className="text-xs text-destructive mt-1 ml-1">
                    {errors.category}
                  </p>
                )}
              </div>

              {/* Amount Fields - Conditional based on category */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6" data-tour="ap-amounts">
                {isCashOnlyCategory ? (
                  // For Bank Account, Cash in Hand, RD, PF - Show only Actual Cash
                  <div className="space-y-2 md:col-span-3">
                    <label htmlFor="actualCash" className="text-sm font-medium">
                      Actual Cash (₹)
                    </label>
                    <NeomorphInput
                      id="actualCash"
                      type="number"
                      step="0.01"
                      className="border border-gray-300"
                      value={formData.actualCash}
                      onChange={e =>
                        handleInputChange('actualCash', e.target.value)
                      }
                      placeholder="0.00"
                      error={errors.actualCash}
                    />
                  </div>
                ) : (
                  // For investments - Show Invested Cash and Current Value
                  <>
                    <div className="space-y-2">
                      <label
                        htmlFor="investedCash"
                        className="text-sm font-medium"
                      >
                        Invested Cash (₹)
                      </label>
                      <NeomorphInput
                        id="investedCash"
                        type="number"
                        step="0.01"
                        className="border border-gray-300"
                        value={formData.investedCash}
                        onChange={e =>
                          handleInputChange('investedCash', e.target.value)
                        }
                        placeholder="0.00"
                        error={errors.investedCash}
                      />
                    </div>
                    <div className="space-y-2">
                      <label
                        htmlFor="currentValue"
                        className="text-sm font-medium"
                      >
                        Current Value (₹)
                      </label>
                      <NeomorphInput
                        id="currentValue"
                        type="number"
                        step="0.01"
                        className="border border-gray-300"
                        value={formData.currentValue}
                        onChange={e =>
                          handleInputChange('currentValue', e.target.value)
                        }
                        placeholder="0.00"
                        error={errors.currentValue}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Month & Year Fields */}
              <div className="grid grid-cols-2 gap-4" data-tour="ap-period">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Month</label>
                  <Select
                    value={formData.month}
                    onValueChange={value => handleInputChange('month', value)}
                  >
                    <SelectTrigger
                      className={`h-12 rounded-xl shadow-neomorph bg-background ${errors.month ? 'border-destructive' : ''}`}
                    >
                      <SelectValue placeholder="Select month" />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTHS.map(month => (
                        <SelectItem key={month} value={month}>
                          {month}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.month && (
                    <p className="text-xs text-destructive mt-1 ml-1">
                      {errors.month}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Year</label>
                  <Select
                    value={formData.year}
                    onValueChange={value => handleInputChange('year', value)}
                  >
                    <SelectTrigger
                      className={`h-12 rounded-xl shadow-neomorph bg-background ${errors.year ? 'border-destructive' : ''}`}
                    >
                      <SelectValue placeholder="Select year" />
                    </SelectTrigger>
                    <SelectContent>
                      {YEARS.map(year => (
                        <SelectItem key={year} value={year.toString()}>
                          {year}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.year && (
                    <p className="text-xs text-destructive mt-1 ml-1">
                      {errors.year}
                    </p>
                  )}
                </div>
              </div>

              {/* Submit Button */}
              <motion.div data-tour="ap-save"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Button
                  type="submit"
                  disabled={isSubmitting || isReadOnly}
                  className="w-full h-12 bg-gradient-primary hover:shadow-hover-glow transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {isReadOnly ? 'Read-only demo account' : isSubmitting ? 'Saving...' : buttonText}
                </Button>
              </motion.div>
              </fieldset>
            </form>
          </GlassCard>

          {!isEditMode && (
            <div className="mt-6" data-tour="ap-bulk">
              <BulkTemplateCard
                savedTitles={savedTitles}
                categories={categories}
                cashOnlyCategories={cashOnlyCategories}
                month={formData.month}
                year={formData.year}
                monthNumber={MONTHS.indexOf(formData.month) + 1}
                isReadOnly={isReadOnly}
                onImported={() => navigate('/statistics')}
              />
            </div>
          )}
        </motion.div>

        {/* Summary Sidebar */}
        <motion.div
          className="space-y-6"
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
        >
          {/* Preview Card */}
          <GlassCard className="p-6" data-tour="ap-preview">
            <h3 className="text-lg font-semibold mb-4">Preview</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Title:</span>
                <span className="font-medium">
                  {formData.title || 'Not set'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Category:</span>
                <span className="font-medium">
                  {formData.category || 'Not selected'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  Actual Cash:
                </span>
                <span className="font-medium text-success">
                  {formData.actualCash
                    ? formatCurrency(Number(formData.actualCash))
                    : '₹0'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  Invested Cash:
                </span>
                <span className="font-medium text-warning">
                  {formData.investedCash
                    ? formatCurrency(Number(formData.investedCash))
                    : '₹0'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  Current Value:
                </span>
                <span className="font-medium text-primary">
                  {formData.currentValue
                    ? formatCurrency(Number(formData.currentValue))
                    : '₹0'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Period:</span>
                <span className="font-medium">
                  {formData.month && formData.year
                    ? `${formData.month} ${formData.year}`
                    : 'Not selected'}
                </span>
              </div>
            </div>
          </GlassCard>

          {/* Quick Stats */}
          <GlassCard className="p-6">
            <h3 className="text-lg font-semibold mb-4">Quick Tips</h3>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Wallet className="h-5 w-5 text-primary mt-0.5" />
                <div>
                  <p className="text-sm font-medium">Actual Cash</p>
                  <p className="text-xs text-muted-foreground">
                    Current market value or available balance
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <TrendingUp className="h-5 w-5 text-chart-3 mt-0.5" />
                <div>
                  <p className="text-sm font-medium">Invested Cash</p>
                  <p className="text-xs text-muted-foreground">
                    Original amount you invested or deposited
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BarChart3 className="h-5 w-5 text-success mt-0.5" />
                <div>
                  <p className="text-sm font-medium">Current Value</p>
                  <p className="text-xs text-muted-foreground">
                    Present worth including gains or losses
                  </p>
                </div>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </div>
  )
}
