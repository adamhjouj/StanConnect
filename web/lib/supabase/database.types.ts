export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      applications: {
        Row: {
          circle_id: string
          created_at: string
          effort_statement: string
          id: string
          private_review_note: string | null
          source_links: Json
          submitted_at: string
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          circle_id: string
          created_at?: string
          effort_statement: string
          id?: string
          private_review_note?: string | null
          source_links?: Json
          submitted_at?: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          circle_id?: string
          created_at?: string
          effort_statement?: string
          id?: string
          private_review_note?: string | null
          source_links?: Json
          submitted_at?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "applications_circle_id_user_id_fkey"
            columns: ["circle_id", "user_id"]
            isOneToOne: true
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor_id: string | null
          circle_id: string
          created_at: string
          id: string
          metadata: Json
          target_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          circle_id: string
          created_at?: string
          id?: string
          metadata?: Json
          target_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          circle_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          target_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      circles: {
        Row: {
          active: boolean
          cadence_days: number
          city: string
          created_at: string
          id: string
          is_demo: boolean
          name: string
          timezone: string
          updated_at: string
          version: number
        }
        Insert: {
          active?: boolean
          cadence_days?: number
          city?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name: string
          timezone?: string
          updated_at?: string
          version?: number
        }
        Update: {
          active?: boolean
          cadence_days?: number
          city?: string
          created_at?: string
          id?: string
          is_demo?: boolean
          name?: string
          timezone?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      content_evidence: {
        Row: {
          circle_share: boolean
          created_at: string
          deleted_at: string | null
          id: string
          kind: string
          owner_id: string
          pair_share: boolean
          revision: number
          source_url: string | null
          text: string
          updated_at: string
        }
        Insert: {
          circle_share?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind: string
          owner_id: string
          pair_share?: boolean
          revision?: number
          source_url?: string | null
          text: string
          updated_at?: string
        }
        Update: {
          circle_share?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          owner_id?: string
          pair_share?: boolean
          revision?: number
          source_url?: string | null
          text?: string
          updated_at?: string
        }
        Relationships: []
      }
      creator_cards: {
        Row: {
          bio: string
          card_share: boolean
          city: string
          created_at: string
          deleted_at: string | null
          display_name: string
          format_tags: string[]
          links: Json
          need_tags: string[]
          niche_tags: string[]
          stage: string | null
          strength_tags: string[]
          timezone: string
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          bio?: string
          card_share?: boolean
          city?: string
          created_at?: string
          deleted_at?: string | null
          display_name?: string
          format_tags?: string[]
          links?: Json
          need_tags?: string[]
          niche_tags?: string[]
          stage?: string | null
          strength_tags?: string[]
          timezone?: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          bio?: string
          card_share?: boolean
          city?: string
          created_at?: string
          deleted_at?: string | null
          display_name?: string
          format_tags?: string[]
          links?: Json
          need_tags?: string[]
          niche_tags?: string[]
          stage?: string | null
          strength_tags?: string[]
          timezone?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      creator_settings: {
        Row: {
          ai_consent: boolean
          created_at: string
          follower_count: number | null
          follower_reported_at: string | null
          pair_evidence_consent: boolean
          profile_complete: boolean
          travel_note: string | null
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          ai_consent?: boolean
          created_at?: string
          follower_count?: number | null
          follower_reported_at?: string | null
          pair_evidence_consent?: boolean
          profile_complete?: boolean
          travel_note?: string | null
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          ai_consent?: boolean
          created_at?: string
          follower_count?: number | null
          follower_reported_at?: string | null
          pair_evidence_consent?: boolean
          profile_complete?: boolean
          travel_note?: string | null
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      creator_summaries: {
        Row: {
          approved_at: string | null
          created_at: string
          error_code: string | null
          input_hash: string
          lease_token: string | null
          lease_until: string | null
          model_version: string
          origin: string
          prompt_version: string
          result: Json | null
          schema_version: string
          status: string
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          created_at?: string
          error_code?: string | null
          input_hash?: string
          lease_token?: string | null
          lease_until?: string | null
          model_version?: string
          origin?: string
          prompt_version?: string
          result?: Json | null
          schema_version?: string
          status?: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          created_at?: string
          error_code?: string | null
          input_hash?: string
          lease_token?: string | null
          lease_until?: string | null
          model_version?: string
          origin?: string
          prompt_version?: string
          result?: Json | null
          schema_version?: string
          status?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      curator_roles: {
        Row: {
          circle_id: string
          created_at: string
          granted_at: string
          granted_by: string | null
          user_id: string
        }
        Insert: {
          circle_id: string
          created_at?: string
          granted_at?: string
          granted_by?: string | null
          user_id: string
        }
        Update: {
          circle_id?: string
          created_at?: string
          granted_at?: string
          granted_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_roles_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          circle_id: string
          close_reason: string | null
          created_at: string
          expires_at: string
          id: string
          inspiration_handle: string | null
          recipient_ack_at: string | null
          recipient_email_normalized: string
          recipient_id: string | null
          redeemed_at: string | null
          replaces_invite_id: string | null
          sponsor_ack_at: string
          sponsor_attribution_consent: boolean
          sponsor_id: string
          status: string
          token_hash: string
          updated_at: string
        }
        Insert: {
          circle_id: string
          close_reason?: string | null
          created_at?: string
          expires_at: string
          id?: string
          inspiration_handle?: string | null
          recipient_ack_at?: string | null
          recipient_email_normalized: string
          recipient_id?: string | null
          redeemed_at?: string | null
          replaces_invite_id?: string | null
          sponsor_ack_at: string
          sponsor_attribution_consent: boolean
          sponsor_id: string
          status: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          circle_id?: string
          close_reason?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          inspiration_handle?: string | null
          recipient_ack_at?: string | null
          recipient_email_normalized?: string
          recipient_id?: string | null
          redeemed_at?: string | null
          replaces_invite_id?: string | null
          sponsor_ack_at?: string
          sponsor_attribution_consent?: boolean
          sponsor_id?: string
          status?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_circle_id_sponsor_id_fkey"
            columns: ["circle_id", "sponsor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "invites_replaces_invite_id_fkey"
            columns: ["replaces_invite_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id"]
          },
        ]
      }
      known_connections: {
        Row: {
          a: string
          a_ack_at: string | null
          a_attribution_consent: boolean
          b: string
          b_ack_at: string | null
          b_attribution_consent: boolean
          circle_id: string
          created_at: string
          id: string
          source_invite_id: string | null
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          a: string
          a_ack_at?: string | null
          a_attribution_consent?: boolean
          b: string
          b_ack_at?: string | null
          b_attribution_consent?: boolean
          circle_id: string
          created_at?: string
          id?: string
          source_invite_id?: string | null
          status: string
          updated_at?: string
          version?: number
        }
        Update: {
          a?: string
          a_ack_at?: string | null
          a_attribution_consent?: boolean
          b?: string
          b_ack_at?: string | null
          b_attribution_consent?: boolean
          circle_id?: string
          created_at?: string
          id?: string
          source_invite_id?: string | null
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "known_connections_circle_id_a_fkey"
            columns: ["circle_id", "a"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "known_connections_circle_id_b_fkey"
            columns: ["circle_id", "b"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "known_connections_source_invite_id_fkey"
            columns: ["source_invite_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id"]
          },
        ]
      }
      match_briefs: {
        Row: {
          created_at: string
          error_code: string | null
          input_hash: string
          input_snapshot: Json
          lease_token: string | null
          lease_until: string | null
          match_id: string
          model_version: string | null
          origin: string
          prompt_version: string | null
          result: Json | null
          schema_version: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error_code?: string | null
          input_hash: string
          input_snapshot: Json
          lease_token?: string | null
          lease_until?: string | null
          match_id: string
          model_version?: string | null
          origin?: string
          prompt_version?: string | null
          result?: Json | null
          schema_version?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          input_hash?: string
          input_snapshot?: Json
          lease_token?: string | null
          lease_until?: string | null
          match_id?: string
          model_version?: string | null
          origin?: string
          prompt_version?: string | null
          result?: Json | null
          schema_version?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_briefs_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      match_members: {
        Row: {
          created_at: string
          match_id: string
          released_at: string | null
          responded_at: string | null
          response: string
          round_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          match_id: string
          released_at?: string | null
          responded_at?: string | null
          response?: string
          round_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          match_id?: string
          released_at?: string | null
          responded_at?: string | null
          response?: string
          round_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_members_match_id_round_id_fkey"
            columns: ["match_id", "round_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id", "round_id"]
          },
          {
            foreignKeyName: "match_members_round_id_user_id_fkey"
            columns: ["round_id", "user_id"]
            isOneToOne: false
            referencedRelation: "round_entries"
            referencedColumns: ["round_id", "user_id"]
          },
        ]
      }
      match_messages: {
        Row: {
          author_id: string
          body: string
          client_message_id: string
          created_at: string
          id: string
          match_id: string
        }
        Insert: {
          author_id: string
          body: string
          client_message_id: string
          created_at?: string
          id?: string
          match_id: string
        }
        Update: {
          author_id?: string
          body?: string
          client_message_id?: string
          created_at?: string
          id?: string
          match_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_messages_match_id_author_id_fkey"
            columns: ["match_id", "author_id"]
            isOneToOne: false
            referencedRelation: "match_members"
            referencedColumns: ["match_id", "user_id"]
          },
          {
            foreignKeyName: "match_messages_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          a: string
          b: string
          context_snapshot: Json
          created_at: string
          current_version: number
          id: string
          plan_notice: string | null
          planning_deadline: string
          response_deadline: string
          round_id: string
          run_id: string
          scheduled_version: number | null
          status: string
          suggested_slot: Json
          updated_at: string
          version: number
        }
        Insert: {
          a: string
          b: string
          context_snapshot: Json
          created_at?: string
          current_version?: number
          id?: string
          plan_notice?: string | null
          planning_deadline: string
          response_deadline: string
          round_id: string
          run_id: string
          scheduled_version?: number | null
          status?: string
          suggested_slot: Json
          updated_at?: string
          version?: number
        }
        Update: {
          a?: string
          b?: string
          context_snapshot?: Json
          created_at?: string
          current_version?: number
          id?: string
          plan_notice?: string | null
          planning_deadline?: string
          response_deadline?: string
          round_id?: string
          run_id?: string
          scheduled_version?: number | null
          status?: string
          suggested_slot?: Json
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "matches_round_id_a_fkey"
            columns: ["round_id", "a"]
            isOneToOne: false
            referencedRelation: "round_entries"
            referencedColumns: ["round_id", "user_id"]
          },
          {
            foreignKeyName: "matches_round_id_b_fkey"
            columns: ["round_id", "b"]
            isOneToOne: false
            referencedRelation: "round_entries"
            referencedColumns: ["round_id", "user_id"]
          },
          {
            foreignKeyName: "matches_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_run_id_round_id_fkey"
            columns: ["run_id", "round_id"]
            isOneToOne: false
            referencedRelation: "round_runs"
            referencedColumns: ["id", "round_id"]
          },
          {
            foreignKeyName: "matches_scheduled_proposal"
            columns: ["id", "scheduled_version"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["match_id", "version"]
          },
        ]
      }
      meeting_reports: {
        Row: {
          answer: string
          created_at: string
          match_id: string
          proposal_version: number
          submitted_at: string
          user_id: string
        }
        Insert: {
          answer: string
          created_at?: string
          match_id: string
          proposal_version: number
          submitted_at: string
          user_id: string
        }
        Update: {
          answer?: string
          created_at?: string
          match_id?: string
          proposal_version?: number
          submitted_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_reports_match_id_proposal_version_fkey"
            columns: ["match_id", "proposal_version"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["match_id", "version"]
          },
          {
            foreignKeyName: "meeting_reports_match_id_user_id_fkey"
            columns: ["match_id", "user_id"]
            isOneToOne: true
            referencedRelation: "match_members"
            referencedColumns: ["match_id", "user_id"]
          },
        ]
      }
      member_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          circle_id: string
          created_at: string
        }
        Insert: {
          blocked_id: string
          blocker_id: string
          circle_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          circle_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_blocks_circle_id_blocked_id_fkey"
            columns: ["circle_id", "blocked_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "member_blocks_circle_id_blocker_id_fkey"
            columns: ["circle_id", "blocker_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
        ]
      }
      memberships: {
        Row: {
          admitted_at: string | null
          circle_id: string
          created_at: string
          inspiration_handle: string | null
          invite_allowance: number
          invite_id: string | null
          path: string
          public_reason: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string
          version: number
        }
        Insert: {
          admitted_at?: string | null
          circle_id: string
          created_at?: string
          inspiration_handle?: string | null
          invite_allowance?: number
          invite_id?: string | null
          path: string
          public_reason?: string | null
          reviewed_by?: string | null
          status: string
          updated_at?: string
          user_id: string
          version?: number
        }
        Update: {
          admitted_at?: string | null
          circle_id?: string
          created_at?: string
          inspiration_handle?: string | null
          invite_allowance?: number
          invite_id?: string | null
          path?: string
          public_reason?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "memberships_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_invite_id_circle_id_user_id_fkey"
            columns: ["invite_id", "circle_id", "user_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id", "circle_id", "recipient_id"]
          },
        ]
      }
      mutation_receipts: {
        Row: {
          actor_id: string
          body_hash: string
          created_at: string
          operation: string
          request_id: string
          result: Json
        }
        Insert: {
          actor_id: string
          body_hash: string
          created_at?: string
          operation: string
          request_id: string
          result: Json
        }
        Update: {
          actor_id?: string
          body_hash?: string
          created_at?: string
          operation?: string
          request_id?: string
          result?: Json
        }
        Relationships: []
      }
      plan_approvals: {
        Row: {
          approved_at: string
          created_at: string
          match_id: string
          proposal_version: number
          user_id: string
        }
        Insert: {
          approved_at: string
          created_at?: string
          match_id: string
          proposal_version: number
          user_id: string
        }
        Update: {
          approved_at?: string
          created_at?: string
          match_id?: string
          proposal_version?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_approvals_match_id_proposal_version_fkey"
            columns: ["match_id", "proposal_version"]
            isOneToOne: false
            referencedRelation: "proposals"
            referencedColumns: ["match_id", "version"]
          },
          {
            foreignKeyName: "plan_approvals_match_id_user_id_fkey"
            columns: ["match_id", "user_id"]
            isOneToOne: false
            referencedRelation: "match_members"
            referencedColumns: ["match_id", "user_id"]
          },
        ]
      }
      proposals: {
        Row: {
          author_id: string | null
          created_at: string
          end_at: string
          match_id: string
          origin: string
          planning_deadline: string
          start_at: string
          timezone: string
          venue_id: string
          venue_snapshot: Json
          version: number
        }
        Insert: {
          author_id?: string | null
          created_at?: string
          end_at: string
          match_id: string
          origin: string
          planning_deadline: string
          start_at: string
          timezone: string
          venue_id: string
          venue_snapshot: Json
          version: number
        }
        Update: {
          author_id?: string | null
          created_at?: string
          end_at?: string
          match_id?: string
          origin?: string
          planning_deadline?: string
          start_at?: string
          timezone?: string
          venue_id?: string
          venue_snapshot?: Json
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "proposals_match_id_author_id_fkey"
            columns: ["match_id", "author_id"]
            isOneToOne: false
            referencedRelation: "match_members"
            referencedColumns: ["match_id", "user_id"]
          },
          {
            foreignKeyName: "proposals_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposals_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      round_entries: {
        Row: {
          created_at: string
          intents: string[]
          opt_state: string
          pool_state: string
          prior_unmatched: number
          round_id: string
          share_consent: boolean
          slots: Json
          snapshot: Json
          snapshot_hash: string
          stage_limits: string[] | null
          stage_preference: string | null
          updated_at: string
          user_id: string
          venue_ids: string[]
          version: number
          waitlist_reason: string | null
        }
        Insert: {
          created_at?: string
          intents: string[]
          opt_state?: string
          pool_state?: string
          prior_unmatched?: number
          round_id: string
          share_consent?: boolean
          slots: Json
          snapshot: Json
          snapshot_hash: string
          stage_limits?: string[] | null
          stage_preference?: string | null
          updated_at?: string
          user_id: string
          venue_ids: string[]
          version?: number
          waitlist_reason?: string | null
        }
        Update: {
          created_at?: string
          intents?: string[]
          opt_state?: string
          pool_state?: string
          prior_unmatched?: number
          round_id?: string
          share_consent?: boolean
          slots?: Json
          snapshot?: Json
          snapshot_hash?: string
          stage_limits?: string[] | null
          stage_preference?: string | null
          updated_at?: string
          user_id?: string
          venue_ids?: string[]
          version?: number
          waitlist_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "round_entries_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      round_runs: {
        Row: {
          actor_id: string
          created_at: string
          evaluation_at: string
          id: string
          input_hash: string
          kind: string
          replay_input: Json | null
          request_id: string
          result: Json
          round_id: string
        }
        Insert: {
          actor_id: string
          created_at?: string
          evaluation_at: string
          id?: string
          input_hash: string
          kind: string
          replay_input?: Json | null
          request_id: string
          result: Json
          round_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          evaluation_at?: string
          id?: string
          input_hash?: string
          kind?: string
          replay_input?: Json | null
          request_id?: string
          result?: Json
          round_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "round_runs_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      rounds: {
        Row: {
          algorithm_version: string
          circle_id: string
          created_at: string
          ends_at: string
          id: string
          min_lead_minutes: number
          opt_in_cutoff: string
          planning_window_minutes: number
          response_window_minutes: number
          snapshot_hash: string | null
          starts_at: string
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          algorithm_version?: string
          circle_id: string
          created_at?: string
          ends_at: string
          id?: string
          min_lead_minutes?: number
          opt_in_cutoff: string
          planning_window_minutes?: number
          response_window_minutes?: number
          snapshot_hash?: string | null
          starts_at: string
          status?: string
          updated_at?: string
          version?: number
        }
        Update: {
          algorithm_version?: string
          circle_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          min_lead_minutes?: number
          opt_in_cutoff?: string
          planning_window_minutes?: number
          response_window_minutes?: number
          snapshot_hash?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "rounds_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
      safety_reports: {
        Row: {
          block: boolean
          category: string
          circle_id: string
          created_at: string
          id: string
          match_id: string | null
          note: string
          reporter_id: string
          resolution_note: string | null
          resolved_by: string | null
          status: string
          subject_id: string | null
          updated_at: string
        }
        Insert: {
          block?: boolean
          category: string
          circle_id: string
          created_at?: string
          id?: string
          match_id?: string | null
          note: string
          reporter_id: string
          resolution_note?: string | null
          resolved_by?: string | null
          status?: string
          subject_id?: string | null
          updated_at?: string
        }
        Update: {
          block?: boolean
          category?: string
          circle_id?: string
          created_at?: string
          id?: string
          match_id?: string | null
          note?: string
          reporter_id?: string
          resolution_note?: string | null
          resolved_by?: string | null
          status?: string
          subject_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "safety_reports_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "safety_reports_match_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      sponsorships: {
        Row: {
          circle_id: string
          created_at: string
          id: string
          invite_id: string
          recipient_ack_at: string
          recipient_attribution_consent: boolean
          recipient_id: string
          sponsor_ack_at: string
          sponsor_attribution_consent: boolean
          sponsor_id: string
          updated_at: string
        }
        Insert: {
          circle_id: string
          created_at?: string
          id?: string
          invite_id: string
          recipient_ack_at: string
          recipient_attribution_consent: boolean
          recipient_id: string
          sponsor_ack_at: string
          sponsor_attribution_consent: boolean
          sponsor_id: string
          updated_at?: string
        }
        Update: {
          circle_id?: string
          created_at?: string
          id?: string
          invite_id?: string
          recipient_ack_at?: string
          recipient_attribution_consent?: boolean
          recipient_id?: string
          sponsor_ack_at?: string
          sponsor_attribution_consent?: boolean
          sponsor_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sponsorships_circle_id_recipient_id_fkey"
            columns: ["circle_id", "recipient_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "sponsorships_circle_id_sponsor_id_fkey"
            columns: ["circle_id", "sponsor_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["circle_id", "user_id"]
          },
          {
            foreignKeyName: "sponsorships_invite_id_circle_id_sponsor_id_recipient_id_fkey"
            columns: ["invite_id", "circle_id", "sponsor_id", "recipient_id"]
            isOneToOne: false
            referencedRelation: "invites"
            referencedColumns: ["id", "circle_id", "sponsor_id", "recipient_id"]
          },
        ]
      }
      venues: {
        Row: {
          active: boolean
          address: string
          checked_at: string
          circle_id: string
          city: string
          created_at: string
          id: string
          name: string
          source_url: string
          updated_at: string
          version: number
        }
        Insert: {
          active?: boolean
          address: string
          checked_at: string
          circle_id: string
          city: string
          created_at?: string
          id?: string
          name: string
          source_url: string
          updated_at?: string
          version?: number
        }
        Update: {
          active?: boolean
          address?: string
          checked_at?: string
          circle_id?: string
          city?: string
          created_at?: string
          id?: string
          name?: string
          source_url?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "venues_circle_id_fkey"
            columns: ["circle_id"]
            isOneToOne: false
            referencedRelation: "circles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      sc_ai_claim: {
        Args: {
          p_operation: string
          p_target: string
          p_actor: string
          p_schema: string
          p_prompt: string
          p_model: string
          p_retry?: boolean
        }
        Returns: Json
      }
      sc_ai_lease: {
        Args: {
          p_operation: string
          p_target: string
          p_actor: string
          p_hash: string
          p_lease: string
          p_result?: Json
          p_origin?: string
          p_error?: string
        }
        Returns: boolean
      }
      sc_api: {
        Args: {
          p_method: string
          p_path: string[]
          p_body: Json
          p_request_id?: string
        }
        Returns: Json
      }
      sc_cancel_member: {
        Args: { p_circle: string; p_user: string; p_other?: string }
        Returns: undefined
      }
      sc_instagram_claim: {
        Args: { p_state: string }
        Returns: string
      }
      sc_instagram_finish_login: {
        Args: {
          p_ticket: string
          p_challenge: string
          p_lease: string
          p_email: string
          p_token_hash: string
        }
        Returns: boolean
      }
      sc_instagram_issue: {
        Args: {
          p_state: string
          p_ticket: string
          p_instagram: string
          p_handle: string
        }
        Returns: boolean
      }
      sc_instagram_issue_asset: {
        Args: {
          p_state: string
          p_ticket: string
          p_instagram: string
          p_handle: string
        }
        Returns: boolean
      }
      sc_instagram_link: {
        Args: { p_ticket: string; p_challenge: string; p_user: string }
        Returns: string
      }
      sc_instagram_resolve: {
        Args: { p_ticket: string; p_challenge: string }
        Returns: Json
      }
      sc_instagram_start: {
        Args: { p_state: string; p_platform: string; p_challenge: string }
        Returns: undefined
      }
      sc_member: {
        Args: { p_method: string; p_path: string[]; p_body: Json }
        Returns: Json
      }
      sc_member_application: {
        Args: { p_user: string; p_circle: string }
        Returns: Json
      }
      sc_member_assert_connection: {
        Args: {
          p_user: string
          p_circle: string
          p_other: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_blocked: {
        Args: { p_circle: string; p_a: string; p_b: string }
        Returns: boolean
      }
      sc_member_cancel_all: {
        Args: { p_user: string }
        Returns: undefined
      }
      sc_member_change_allowance: {
        Args: {
          p_actor: string
          p_circle: string
          p_user: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_completed: {
        Args: { p_circle: string; p_user: string }
        Returns: boolean
      }
      sc_member_connections: {
        Args: { p_user: string; p_circle: string }
        Returns: Json
      }
      sc_member_curator_circle: {
        Args: { p_user: string }
        Returns: string
      }
      sc_member_default_circle: {
        Args: { p_user: string }
        Returns: string
      }
      sc_member_directory: {
        Args: { p_circle: string; p_user: string; p_other: string }
        Returns: Json
      }
      sc_member_directory_card: {
        Args: {
          c: Database["public"]["Tables"]["creator_cards"]["Row"]
          m: Database["public"]["Tables"]["memberships"]["Row"]
          p_viewer: string
        }
        Returns: Json
      }
      sc_member_edit_connection: {
        Args: {
          p_user: string
          p_edge: string
          p_body: Json
          p_respond: boolean
        }
        Returns: Json
      }
      sc_member_expire_invites: {
        Args: { p_circle: string; p_sponsor: string; p_now: string }
        Returns: undefined
      }
      sc_member_format_application: {
        Args: { a: Database["public"]["Tables"]["applications"]["Row"] }
        Returns: Json
      }
      sc_member_format_card: {
        Args: { c: Database["public"]["Tables"]["creator_cards"]["Row"] }
        Returns: Json
      }
      sc_member_format_circle: {
        Args: { c: Database["public"]["Tables"]["circles"]["Row"] }
        Returns: Json
      }
      sc_member_format_connection: {
        Args: {
          k: Database["public"]["Tables"]["known_connections"]["Row"]
          p_user: string
        }
        Returns: Json
      }
      sc_member_format_evidence: {
        Args: { e: Database["public"]["Tables"]["content_evidence"]["Row"] }
        Returns: Json
      }
      sc_member_format_invite: {
        Args: {
          i: Database["public"]["Tables"]["invites"]["Row"]
          p_now: string
        }
        Returns: Json
      }
      sc_member_format_membership: {
        Args: { m: Database["public"]["Tables"]["memberships"]["Row"] }
        Returns: Json
      }
      sc_member_format_report: {
        Args: {
          r: Database["public"]["Tables"]["safety_reports"]["Row"]
          p_curator: boolean
        }
        Returns: Json
      }
      sc_member_format_settings: {
        Args: { s: Database["public"]["Tables"]["creator_settings"]["Row"] }
        Returns: Json
      }
      sc_member_format_summary: {
        Args: { s: Database["public"]["Tables"]["creator_summaries"]["Row"] }
        Returns: Json
      }
      sc_member_invalidate_summary: {
        Args: { p_user: string }
        Returns: undefined
      }
      sc_member_invite_counts: {
        Args: { p_circle: string; p_user: string; p_now: string }
        Returns: {
          used: number
          reserved: number
        }[]
      }
      sc_member_invite_list: {
        Args: { p_circle: string; p_user: string; p_now: string }
        Returns: Json
      }
      sc_member_is_admitted: {
        Args: { p_circle: string; p_user: string }
        Returns: boolean
      }
      sc_member_is_complete: {
        Args: { p_user: string }
        Returns: boolean
      }
      sc_member_is_curator: {
        Args: { p_circle: string; p_user: string }
        Returns: boolean
      }
      sc_member_issue: {
        Args: {
          p_user: string
          p_circle: string
          p_invite: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_links: {
        Args: { p_links: Json }
        Returns: boolean
      }
      sc_member_lock: {
        Args: { p_circle: string }
        Returns: undefined
      }
      sc_member_lock_profile: {
        Args: { p_user: string }
        Returns: undefined
      }
      sc_member_me: {
        Args: { p_user: string; p_circle: string }
        Returns: Json
      }
      sc_member_moderate: {
        Args: {
          p_actor: string
          p_circle: string
          p_user: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_normalize_tags: {
        Args: { p_tags: Json }
        Returns: string[]
      }
      sc_member_overview: {
        Args: {
          p_circle: string
          p_actor: string
          p_application: string
          p_limit: number
        }
        Returns: Json
      }
      sc_member_owned_evidence: {
        Args: { p_user: string }
        Returns: Json
      }
      sc_member_provenance: {
        Args: {
          m: Database["public"]["Tables"]["memberships"]["Row"]
          p_viewer: string
        }
        Returns: Json
      }
      sc_member_redeem: {
        Args: {
          p_user: string
          p_email: string
          p_body: Json
          p_inspect: boolean
        }
        Returns: Json
      }
      sc_member_resolve_report: {
        Args: { p_actor: string; p_report: string; p_body: Json }
        Returns: Json
      }
      sc_member_review: {
        Args: {
          p_actor: string
          p_circle: string
          p_user: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_revoke: {
        Args: { p_user: string; p_invite: string; p_status: string }
        Returns: Json
      }
      sc_member_revoke_sponsor: {
        Args: { p_circle: string; p_sponsor: string }
        Returns: undefined
      }
      sc_member_round_details: {
        Args: { p_circle: string }
        Returns: Json
      }
      sc_member_save_application: {
        Args: {
          p_user: string
          p_circle: string
          p_body: Json
          p_create: boolean
        }
        Returns: Json
      }
      sc_member_save_evidence: {
        Args: {
          p_user: string
          p_method: string
          p_evidence: string
          p_body: Json
        }
        Returns: Json
      }
      sc_member_save_profile: {
        Args: { p_user: string; p_body: Json }
        Returns: Json
      }
      sc_member_submit_report: {
        Args: { p_user: string; p_circle: string; p_body: Json }
        Returns: Json
      }
      sc_member_tags: {
        Args: { p_tags: string[] }
        Returns: boolean
      }
      sc_member_url: {
        Args: { p_url: string }
        Returns: boolean
      }
      sc_member_verified_email: {
        Args: { p_user: string }
        Returns: string
      }
      sc_member_visible: {
        Args: { p_circle: string; p_viewer: string; p_other: string }
        Returns: boolean
      }
      sc_member_withdraw: {
        Args: { p_user: string; p_circle: string; p_version: number }
        Returns: Json
      }
      sc_operator_bootstrap: {
        Args: { p_circle: string; p_founders: string[]; p_apply?: boolean }
        Returns: Json
      }
      sc_operator_demo: {
        Args: { p_phase: string }
        Returns: Json
      }
      sc_operator_maintain: {
        Args: { p_circle: string; p_user?: string; p_apply?: boolean }
        Returns: Json
      }
      sc_placement_eligible: {
        Args: { p_user: string; p_circle: string }
        Returns: boolean
      }
      sc_placement_finish: {
        Args: { p_user: string; p_request: string; p_inspiration: string }
        Returns: Json
      }
      sc_placement_job: {
        Args: { p_user: string; p_request?: string; p_inspirations?: string[] }
        Returns: Json
      }
      sc_redact_member: {
        Args: { p_user: string; p_evidence: string; p_scope: string }
        Returns: undefined
      }
      sc_round: {
        Args:
          | {
              p_method: string
              p_path: string[]
              p_body: Json
              p_request_id: string
            }
          | { p_method: string; p_path: string[]; p_body: Json }
        Returns: Json
      }
      sc_round_circle_projection: {
        Args: { p_circle: string; p_user: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof Database },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof Database },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof Database }
  ? Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

