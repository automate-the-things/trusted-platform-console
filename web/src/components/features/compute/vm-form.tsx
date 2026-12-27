'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { numberFieldProps } from '@/lib/number-field';
import { Textarea } from '@/components/ui/textarea';
import { useCompute, useMutation, useToast, MutationError } from '@/hooks';

const formSchema = z.object({
  name: z.string().min(1, 'Name is required').max(64, 'Name too long'),
  description: z.string().optional(),
  vcpus: z.number().min(1).max(64),
  memoryMB: z.number().min(512).max(524288),
  // CreateVM takes a disk size in whole gigabytes (DiskConfig.sizeGb): the
  // form asks in that unit, so the size sent is the size shown.
  storageGB: z
    .number()
    .int('Storage must be a whole number of gigabytes')
    .min(1, 'Storage must be at least 1 GB')
    .max(10240, 'Storage must be at most 10240 GB'),
});

type FormValues = z.infer<typeof formSchema>;

interface VMFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function VMForm({ open, onOpenChange, onSuccess }: VMFormProps) {
  const compute = useCompute();
  const { toast } = useToast();

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: '',
      description: '',
      vcpus: 2,
      memoryMB: 2048,
      storageGB: 20,
    },
  });

  const createVMMutation = useMutation(
    (values: FormValues) => {
      // Every value the form shows, and nothing it does not: the form has no
      // network control, so the VM is created without a network interface.
      const description = values.description?.trim();
      const config = {
        name: values.name,
        ...(description ? { description } : {}),
        cpu: { cores: values.vcpus },
        memory: { sizeMb: values.memoryMB },
        disks: [{
          path: `/data/${values.name}.qcow2`,
          type: 'DISK_TYPE_QCOW2' as const,
          sizeGb: values.storageGB,
        }],
        networks: [],
      };
      return compute.createVM({ config });
    },
    {
      onSuccess: () => {
        toast({
          title: 'Success',
          description: 'Virtual machine created successfully',
        });
        form.reset();
        onOpenChange(false);
        onSuccess();
      },
      onError: (error: MutationError) => {
        toast({
          title: 'Error',
          description: `Failed to create VM: ${error.message}`,
          variant: 'destructive',
        });
      },
    }
  );

  const onSubmit = (values: FormValues) => {
    createVMMutation.mutate(values);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create Virtual Machine</DialogTitle>
          <DialogDescription>
            Create a new virtual machine with the specified configuration.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="my-vm" {...field} />
                  </FormControl>
                  <FormDescription>Unique name for the VM</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional description"
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />


            <div className="grid grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="vcpus"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>vCPUs</FormLabel>
                    <FormControl>
                      <Input type="number" min={1} max={64} {...numberFieldProps(field)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="memoryMB"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Memory (MB)</FormLabel>
                    <FormControl>
                      <Input type="number" min={512} {...numberFieldProps(field)} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="storageGB"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Storage (GB)</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        // The schema says why a fraction is refused; the
                        // browser's step check would block it without a word.
                        step="any"
                        {...numberFieldProps(field)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={createVMMutation.isLoading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createVMMutation.isLoading}>
                {createVMMutation.isLoading ? 'Creating...' : 'Create VM'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
