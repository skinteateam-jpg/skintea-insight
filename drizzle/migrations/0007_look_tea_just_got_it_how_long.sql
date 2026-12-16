ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_verdict_check;
ALTER TABLE public.product_post_items ADD CONSTRAINT product_post_items_verdict_check CHECK (verdict = ANY (ARRAY['Repurchased','Would buy again','On the fence','Wouldn''t repurchase','Just got it']));
ALTER TABLE public.product_post_items ADD COLUMN IF NOT EXISTS how_long text;
ALTER TABLE public.product_post_items DROP CONSTRAINT IF EXISTS product_post_items_how_long_check;
ALTER TABLE public.product_post_items ADD CONSTRAINT product_post_items_how_long_check CHECK (how_long IS NULL OR how_long = ANY (ARRAY['First try','2 weeks','1 month','3+ months','Used it up']));