from rest_framework import serializers

from .models import ProfileChangeHistory


class ProfileChangeHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProfileChangeHistory
        fields = (
            'id',
            'section',
            'related_record_id',
            'field_name',
            'previous_value',
            'new_value',
            'source',
            'confirmation_status',
            'created_at',
            'confirmed_at',
        )
        read_only_fields = fields
