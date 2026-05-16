-- Run this in Supabase SQL Editor (https://supabase.com/dashboard/project/wukapojcmrkcrhexgzfy/sql)

-- Table to store user vocabulary data
CREATE TABLE IF NOT EXISTS user_data (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{"sets":[],"folders":[]}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE user_data ENABLE ROW LEVEL SECURITY;

-- Policy: users can only read their own data
DROP POLICY IF EXISTS "Users can read own data" ON user_data;
CREATE POLICY "Users can read own data" ON user_data
  FOR SELECT USING (auth.uid() = id);

-- Policy: users can insert their own data
DROP POLICY IF EXISTS "Users can insert own data" ON user_data;
CREATE POLICY "Users can insert own data" ON user_data
  FOR INSERT WITH CHECK (auth.uid() = id);

-- Policy: users can update their own data
DROP POLICY IF EXISTS "Users can update own data" ON user_data;
CREATE POLICY "Users can update own data" ON user_data
  FOR UPDATE USING (auth.uid() = id);

-- Policy: users can delete their own data
DROP POLICY IF EXISTS "Users can delete own data" ON user_data;
CREATE POLICY "Users can delete own data" ON user_data
  FOR DELETE USING (auth.uid() = id);

-- Public online set sharing
CREATE TABLE IF NOT EXISTS shared_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE shared_sets ENABLE ROW LEVEL SECURITY;

-- Anyone can open/import a shared set link
DROP POLICY IF EXISTS "Anyone can read shared sets" ON shared_sets;
CREATE POLICY "Anyone can read shared sets" ON shared_sets
  FOR SELECT USING (true);

-- Logged-in users can create shares for their own account
DROP POLICY IF EXISTS "Users can create own shared sets" ON shared_sets;
CREATE POLICY "Users can create own shared sets" ON shared_sets
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

-- Owners can delete their shared sets
DROP POLICY IF EXISTS "Users can delete own shared sets" ON shared_sets;
CREATE POLICY "Users can delete own shared sets" ON shared_sets
  FOR DELETE USING (auth.uid() = owner_id);