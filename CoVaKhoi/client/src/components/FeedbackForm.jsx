import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import axios from 'axios';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import { Notice } from './Common.jsx';

export const feedbackSchema = yup.object({
  message: yup.string().trim().required('Vui lòng nhập nội dung góp ý.').max(900, 'Nội dung tối đa 900 ký tự.'),
});
export default function FeedbackForm({ onSuccess }) {
  const [error, setError] = useState('');
  const { control, handleSubmit, reset, formState: { isSubmitting } } = useForm({
    defaultValues: { message: '' }, resolver: yupResolver(feedbackSchema), mode: 'onSubmit', reValidateMode: 'onChange',
  });
  async function submit(values) {
    setError('');
    try {
      await axios.post('/api/feedback', values, { withCredentials: true, timeout: 20000 });
      reset();
      onSuccess();
    } catch (e) {
      setError(e.response?.data?.error || 'Chưa gửi được góp ý. Vui lòng thử lại.');
    }
  }
  return <form className="form" noValidate onSubmit={handleSubmit(submit)}>
    <Controller name="message" control={control} render={({ field, fieldState }) =>
      <TextField {...field} label="Nội dung góp ý" fullWidth multiline minRows={2} size="small"
        error={!!fieldState.error} helperText={fieldState.error?.message || 'Tối đa 900 ký tự'}
        slotProps={{ htmlInput: { maxLength: 900 } }}
        sx={{ '& .MuiInputBase-root, & .MuiInputLabel-root, & .MuiFormHelperText-root': { fontFamily: 'inherit' } }} />} />
    <Notice text={error} />
    <Button type="submit" variant="outlined" disabled={isSubmitting} sx={{ color: '#162938', borderColor: '#a4b8c1', fontFamily: 'inherit', textTransform: 'none' }}>
      {isSubmitting ? 'Đang gửi…' : 'Gửi góp ý'}
    </Button>
  </form>;
}
